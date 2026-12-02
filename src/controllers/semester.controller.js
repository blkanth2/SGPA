const { pool } = require('../config/db');
const {
  loadRegulation,
  computeSgpaFromScale,
  calculateSgpa,
  calculateCgpa,
  calculateCumulativeCgpa,
  convertCgpaToPercentage,
  ValidationError,
} = require('../services/calculationEngine');
const { generateVerificationCode } = require('../utils/authUtils');
const { recordAuditEvent } = require('../utils/auditLog');

async function regulationByCode(code) {
  const r = await pool.query('SELECT * FROM regulations WHERE code = $1 AND is_active = TRUE', [code.toUpperCase()]);
  if (!r.rows.length) throw new ValidationError(`Unknown regulation "${code}".`);
  return r.rows[0];
}

const STORED_SEMESTER_WARNING =
  'This saved semester contains subject data that cannot be recalculated with the current regulation. Stored semester totals are shown; review the subjects and regulation before editing.';

function getStoredSemesterFallback(record, subjects, scaleMap) {
  const normalizedSubjects = subjects.map((subject) => ({
    ...(subject.id ? { id: subject.id } : {}),
    subjectCode: subject.subjectCode ?? subject.subject_code ?? null,
    subjectName: subject.subjectName ?? subject.subject_name,
    credits: Number(subject.credits),
    gradeLetter: String(subject.gradeLetter ?? subject.grade_letter ?? '').trim().toUpperCase(),
  }));
  const gradeRows = normalizedSubjects.map((subject) => scaleMap.get(subject.gradeLetter));
  const hasValidSubjectDetails = normalizedSubjects.length > 0
    && normalizedSubjects.every((subject) => (
      subject.subjectName && subject.subjectName.trim() && subject.gradeLetter
    ));
  const hasInvalidCredits = normalizedSubjects.some((subject) => {
    const credits = subject.credits;
    return !Number.isFinite(credits)
      || credits < -5
      || credits > 20;
  });
  const recalculatedCredits = normalizedSubjects.reduce(
    (total, subject, index) => total + (gradeRows[index]?.is_passing ? subject.credits : 0),
    0
  );
  const needsStoredTotals = hasInvalidCredits
    || gradeRows.some((grade) => !grade)
    || !Number.isFinite(recalculatedCredits)
    || recalculatedCredits <= 0;
  const sgpa = Number(record.sgpa);
  const totalCredits = Number(record.total_credits);
  const earnedCredits = Number(record.earned_credits);

  if (
    !hasValidSubjectDetails
    || !needsStoredTotals
    || !Number.isFinite(sgpa)
    || !Number.isFinite(totalCredits)
    || !Number.isFinite(earnedCredits)
    || totalCredits < 0
    || earnedCredits < 0
  ) {
    return null;
  }

  return {
    sgpa,
    totalCredits,
    earnedCredits,
    failedCount: gradeRows.filter((grade) => grade && !grade.is_passing).length,
    subjects: normalizedSubjects.map((subject, index) => {
      const grade = gradeRows[index];
      return {
        ...subject,
        ...(grade ? {
          gradePoint: Number(grade.grade_point),
          isPassing: grade.is_passing,
        } : {}),
      };
    }),
  };
}

/** POST /api/semesters — calculate + persist a semester result for the logged-in user. */
async function saveSemester(req, res, next) {
  const client = await pool.connect();
  try {
    const { regulationCode, semesterNumber, academicYear, subjects } = req.validated;
    const regulation = await regulationByCode(regulationCode);

    const result = await calculateSgpa({ regulationId: regulation.id, subjects });

    let semesterLabel = null;
    const labelRes = await pool.query(
      'SELECT label FROM regulation_semesters WHERE regulation_id = $1 AND semester_number = $2',
      [regulation.id, semesterNumber]
    );
    if (labelRes.rows.length) semesterLabel = labelRes.rows[0].label;

    await client.query('BEGIN');

    // Upsert: if this user already saved this semester+regulation, replace it.
    const existing = await client.query(
      'SELECT id, verification_code FROM semester_records WHERE user_id = $1 AND semester_number = $2 AND regulation_id = $3',
      [req.user.id, semesterNumber, regulation.id]
    );
    const isUpdate = existing.rows.length > 0;

    let recordId;
    let verificationCode;
    if (existing.rows.length) {
      recordId = existing.rows[0].id;
      verificationCode = existing.rows[0].verification_code;
      await client.query(
        `UPDATE semester_records SET sgpa=$1, total_credits=$2, earned_credits=$3, academic_year=$4, semester_label=$5, updated_at=now()
         WHERE id=$6`,
        [result.sgpa, result.totalCredits, result.earnedCredits, academicYear || null, semesterLabel, recordId]
      );
      await client.query('DELETE FROM semester_subjects WHERE semester_record_id = $1', [recordId]);
    } else {
      verificationCode = generateVerificationCode();
      const inserted = await client.query(
        `INSERT INTO semester_records
           (user_id, regulation_id, semester_number, semester_label, sgpa, total_credits, earned_credits, academic_year, verification_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [
          req.user.id,
          regulation.id,
          semesterNumber,
          semesterLabel,
          result.sgpa,
          result.totalCredits,
          result.earnedCredits,
          academicYear || null,
          verificationCode,
        ]
      );
      recordId = inserted.rows[0].id;
    }

    let order = 0;
    for (const s of result.subjects) {
      await client.query(
        `INSERT INTO semester_subjects (semester_record_id, subject_code, subject_name, credits, grade_letter, grade_point, display_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [recordId, s.subjectCode, s.subjectName, s.credits, s.gradeLetter, s.gradePoint, order++]
      );
    }

    await recordAuditEvent(
      req.user.id,
      'semester_saved',
      `${isUpdate ? 'Updated' : 'Saved'} semester ${semesterNumber} (${regulation.code}), SGPA ${Number(result.sgpa).toFixed(2)}.`,
      client
    );
    await client.query('COMMIT');

    res.status(201).json({
      id: recordId,
      verificationCode,
      regulationCode: regulation.code,
      semesterNumber,
      semesterLabel,
      sgpa: result.sgpa,
      totalCredits: result.totalCredits,
      earnedCredits: result.earnedCredits,
      subjects: result.subjects,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    next(err);
  } finally {
    client.release();
  }
}

/** GET /api/semesters — list all saved semesters for the logged-in user, plus computed CGPA. */
async function listSemesters(req, res, next) {
  try {
    const recordsRes = await pool.query(
      `SELECT sr.*, r.code AS regulation_code, r.display_name AS regulation_name, r.percentage_formula
       FROM semester_records sr
       JOIN regulations r ON r.id = sr.regulation_id
       WHERE sr.user_id = $1
       ORDER BY sr.semester_number ASC`,
      [req.user.id]
    );

    const userRes = await pool.query('SELECT cgpa_method FROM users WHERE id = $1', [req.user.id]);
    const method = userRes.rows[0]?.cgpa_method || 'credit_weighted';
    const subjectsRes = await pool.query(
      `SELECT ss.semester_record_id, ss.subject_code, ss.subject_name, ss.credits, ss.grade_letter
       FROM semester_subjects ss
       JOIN semester_records sr ON sr.id = ss.semester_record_id
       WHERE sr.user_id = $1
       ORDER BY sr.semester_number, ss.display_order`,
      [req.user.id]
    );
    const subjectsBySemester = new Map();
    for (const subject of subjectsRes.rows) {
      if (!subjectsBySemester.has(subject.semester_record_id)) {
        subjectsBySemester.set(subject.semester_record_id, []);
      }
      subjectsBySemester.get(subject.semester_record_id).push({
        subjectCode: subject.subject_code,
        subjectName: subject.subject_name,
        credits: Number(subject.credits),
        gradeLetter: subject.grade_letter,
      });
    }

    const regulationIds = Array.from(new Set(recordsRes.rows.map((record) => record.regulation_id)));
    const regulationScales = new Map(await Promise.all(regulationIds.map(async (regulationId) => {
      const { scaleMap } = await loadRegulation(regulationId);
      return [regulationId, scaleMap];
    })));

    const warnings = new Set();
    const semesters = recordsRes.rows.map((r) => {
      const subjects = subjectsBySemester.get(r.id) || [];
      const scaleMap = regulationScales.get(r.regulation_id);
      let result;
      try {
        result = computeSgpaFromScale(subjects, scaleMap);
      } catch (error) {
        result = getStoredSemesterFallback(r, subjects, scaleMap);
        if (!result) throw error;
        warnings.add(STORED_SEMESTER_WARNING);
      }
      return {
        id: r.id,
        regulationCode: r.regulation_code,
        regulationName: r.regulation_name,
        semesterNumber: r.semester_number,
        semesterLabel: r.semester_label,
        sgpa: result.sgpa,
        totalCredits: result.totalCredits,
        earnedCredits: result.earnedCredits,
        backlogCount: result.failedCount,
        academicYear: r.academic_year,
        verificationCode: r.verification_code,
        updatedAt: r.updated_at,
      };
    });

    const semestersWithCgpa = calculateCumulativeCgpa(semesters, method);
    let cgpa = null;
    let percentage = null;
    if (semestersWithCgpa.length) {
      cgpa = calculateCgpa(semestersWithCgpa, method);
      const formula = recordsRes.rows[0].percentage_formula;
      if (semestersWithCgpa.some((semester) => semester.totalCredits > 0)) {
        percentage = convertCgpaToPercentage(cgpa, formula);
      }
    }

    const backlogCount = semestersWithCgpa.reduce((total, semester) => total + semester.backlogCount, 0);
    res.json({
      semesters: semestersWithCgpa,
      cgpa,
      percentage,
      backlogCount,
      cgpaMethod: method,
      warnings: Array.from(warnings),
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/semesters/:id — full detail (with subjects) for one saved semester, owner-only. */
async function getSemester(req, res, next) {
  try {
    const recRes = await pool.query(
      `SELECT sr.*, r.code AS regulation_code, r.display_name AS regulation_name
       FROM semester_records sr JOIN regulations r ON r.id = sr.regulation_id
       WHERE sr.id = $1 AND sr.user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!recRes.rows.length) return res.status(404).json({ error: 'Semester record not found.' });
    const record = recRes.rows[0];

    const subjectsRes = await pool.query(
      'SELECT * FROM semester_subjects WHERE semester_record_id = $1 ORDER BY display_order',
      [record.id]
    );
    const { scaleMap } = await loadRegulation(record.regulation_id);
    const subjects = subjectsRes.rows.map((subject) => ({
      id: subject.id,
      subjectCode: subject.subject_code,
      subjectName: subject.subject_name,
      credits: Number(subject.credits),
      gradeLetter: subject.grade_letter,
    }));
    let result;
    let calculationWarning = null;
    try {
      result = computeSgpaFromScale(subjects, scaleMap);
    } catch (error) {
      result = getStoredSemesterFallback(record, subjects, scaleMap);
      if (!result) throw error;
      calculationWarning = STORED_SEMESTER_WARNING;
    }

    res.json({
      id: record.id,
      regulationCode: record.regulation_code,
      regulationName: record.regulation_name,
      semesterNumber: record.semester_number,
      semesterLabel: record.semester_label,
      sgpa: result.sgpa,
      totalCredits: result.totalCredits,
      earnedCredits: result.earnedCredits,
      backlogCount: result.failedCount,
      calculationWarning,
      academicYear: record.academic_year,
      verificationCode: record.verification_code,
      subjects: result.subjects.map((subject, index) => ({
        ...subject,
        id: subjects[index].id,
      })),
    });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/semesters/:id — recalculate and update an owned semester. */
async function updateSemester(req, res, next) {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    const recordRes = await client.query(
      `SELECT sr.*, r.code AS regulation_code
       FROM semester_records sr JOIN regulations r ON r.id = sr.regulation_id
       WHERE sr.id = $1 AND sr.user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!recordRes.rows.length) return res.status(404).json({ error: 'Semester record not found.' });

    const record = recordRes.rows[0];
    const existingSubjectsRes = await client.query(
      'SELECT id, subject_code, subject_name FROM semester_subjects WHERE semester_record_id = $1 ORDER BY display_order',
      [record.id]
    );
    if (req.validated.subjects.length !== existingSubjectsRes.rows.length) {
      return res.status(400).json({ error: 'The subject list must include every saved subject.' });
    }

    const existingSubjects = new Map(existingSubjectsRes.rows.map((subject) => [subject.id, subject]));
    const submittedIds = new Set();
    const subjects = req.validated.subjects.map((subject) => {
      const existing = existingSubjects.get(subject.id);
      if (!existing || submittedIds.has(subject.id)) {
        throw new ValidationError('One or more subjects do not belong to this semester.');
      }
      submittedIds.add(subject.id);
      return {
        ...subject,
        subjectName: subject.subjectName ?? existing.subject_name,
        subjectCode: subject.subjectCode ?? existing.subject_code ?? '',
      };
    });
    const result = await calculateSgpa({ regulationId: record.regulation_id, subjects });

    await client.query('BEGIN');
    transactionStarted = true;
    await client.query(
      `UPDATE semester_records
       SET sgpa=$1, total_credits=$2, earned_credits=$3, updated_at=now()
       WHERE id=$4 AND user_id=$5`,
      [result.sgpa, result.totalCredits, result.earnedCredits, record.id, req.user.id]
    );
    for (const [order, subject] of result.subjects.entries()) {
      await client.query(
        `UPDATE semester_subjects
         SET subject_code=$1, subject_name=$2, credits=$3, grade_letter=$4, grade_point=$5, display_order=$6
         WHERE id=$7 AND semester_record_id=$8`,
        [
          subject.subjectCode,
          subject.subjectName,
          subject.credits,
          subject.gradeLetter,
          subject.gradePoint,
          order,
          subjects[order].id,
          record.id,
        ]
      );
    }

    await recordAuditEvent(
      req.user.id,
      'semester_saved',
      `Updated semester ${record.semester_number} (${record.regulation_code}), SGPA ${Number(result.sgpa).toFixed(2)}.`,
      client
    );
    await client.query('COMMIT');
    transactionStarted = false;
    res.json({
      id: record.id,
      regulationCode: record.regulation_code,
      semesterNumber: record.semester_number,
      semesterLabel: record.semester_label,
      sgpa: result.sgpa,
      totalCredits: result.totalCredits,
      earnedCredits: result.earnedCredits,
      academicYear: record.academic_year,
      verificationCode: record.verification_code,
      backlogCount: result.failedCount,
      subjects: result.subjects.map((subject, index) => ({
        ...subject,
        id: subjects[index].id,
      })),
    });
  } catch (err) {
    if (transactionStarted) await client.query('ROLLBACK');
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    next(err);
  } finally {
    client.release();
  }
}

/** DELETE /api/semesters/:id — owner-only delete. */
async function deleteSemester(req, res, next) {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    const record = await client.query(
      `SELECT sr.semester_number, sr.sgpa, r.code AS regulation_code
       FROM semester_records sr
       JOIN regulations r ON r.id = sr.regulation_id
       WHERE sr.id = $1 AND sr.user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!record.rows.length) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(404).json({ error: 'Semester record not found.' });
    }

    await client.query(
      'DELETE FROM semester_records WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    const deleted = record.rows[0];
    await recordAuditEvent(
      req.user.id,
      'semester_deleted',
      `Deleted semester ${deleted.semester_number} (${deleted.regulation_code}), SGPA ${Number(deleted.sgpa).toFixed(2)}.`,
      client
    );
    await client.query('COMMIT');
    transactionStarted = false;
    res.json({ ok: true });
  } catch (err) {
    if (transactionStarted) await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

module.exports = {
  saveSemester,
  listSemesters,
  getSemester,
  updateSemester,
  deleteSemester,
  getStoredSemesterFallback,
};
