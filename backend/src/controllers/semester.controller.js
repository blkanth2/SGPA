const { pool } = require('../config/db');
const { calculateSgpa, calculateCgpa, convertCgpaToPercentage, ValidationError } = require('../services/calculationEngine');
const { generateVerificationCode } = require('../utils/authUtils');

async function regulationByCode(code) {
  const r = await pool.query('SELECT * FROM regulations WHERE code = $1 AND is_active = TRUE', [code.toUpperCase()]);
  if (!r.rows.length) throw new ValidationError(`Unknown regulation "${code}".`);
  return r.rows[0];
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
    const backlogRes = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM semester_subjects ss
       JOIN semester_records sr ON sr.id = ss.semester_record_id
       WHERE sr.user_id = $1 AND UPPER(ss.grade_letter) IN ('F', 'AB')`,
      [req.user.id]
    );

    const semesters = recordsRes.rows.map((r) => ({
      id: r.id,
      regulationCode: r.regulation_code,
      regulationName: r.regulation_name,
      semesterNumber: r.semester_number,
      semesterLabel: r.semester_label,
      sgpa: Number(r.sgpa),
      totalCredits: Number(r.total_credits),
      earnedCredits: Number(r.earned_credits),
      academicYear: r.academic_year,
      verificationCode: r.verification_code,
      updatedAt: r.updated_at,
    }));

    let cgpa = null;
    let percentage = null;
    if (semesters.length) {
      cgpa = calculateCgpa(semesters, method);
      const formula = recordsRes.rows[0].percentage_formula;
      percentage = convertCgpaToPercentage(cgpa, formula);
    }

    res.json({ semesters, cgpa, percentage, backlogCount: backlogRes.rows[0].count, cgpaMethod: method });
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

    res.json({
      id: record.id,
      regulationCode: record.regulation_code,
      regulationName: record.regulation_name,
      semesterNumber: record.semester_number,
      semesterLabel: record.semester_label,
      sgpa: Number(record.sgpa),
      totalCredits: Number(record.total_credits),
      earnedCredits: Number(record.earned_credits),
      academicYear: record.academic_year,
      verificationCode: record.verification_code,
      subjects: subjectsRes.rows.map((s) => ({
        subjectCode: s.subject_code,
        subjectName: s.subject_name,
        credits: Number(s.credits),
        gradeLetter: s.grade_letter,
        gradePoint: Number(s.grade_point),
      })),
    });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/semesters/:id — recalculate and update an owned semester. */
async function updateSemester(req, res, next) {
  const client = await pool.connect();
  try {
    const { subjects } = req.validated;
    const existingRes = await client.query(
      `SELECT sr.*, r.id AS regulation_id, r.code AS regulation_code
       FROM semester_records sr JOIN regulations r ON r.id = sr.regulation_id
       WHERE sr.id = $1 AND sr.user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!existingRes.rows.length) return res.status(404).json({ error: 'Semester record not found.' });
    const record = existingRes.rows[0];
    const result = await calculateSgpa({ regulationId: record.regulation_id, subjects });

    await client.query('BEGIN');
    await client.query(
      `UPDATE semester_records
       SET sgpa=$1, total_credits=$2, earned_credits=$3, updated_at=now()
       WHERE id=$4 AND user_id=$5`,
      [result.sgpa, result.totalCredits, result.earnedCredits, record.id, req.user.id]
    );
    await client.query('DELETE FROM semester_subjects WHERE semester_record_id = $1', [record.id]);

    for (const [order, subject] of result.subjects.entries()) {
      await client.query(
        `INSERT INTO semester_subjects
          (semester_record_id, subject_code, subject_name, credits, grade_letter, grade_point, display_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [record.id, subject.subjectCode, subject.subjectName, subject.credits, subject.gradeLetter, subject.gradePoint, order]
      );
    }
    await client.query('COMMIT');

    res.json({
      id: record.id,
      regulationCode: record.regulation_code,
      semesterNumber: record.semester_number,
      semesterLabel: record.semester_label,
      sgpa: result.sgpa,
      totalCredits: result.totalCredits,
      earnedCredits: result.earnedCredits,
      academicYear: record.academic_year,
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

/** DELETE /api/semesters/:id — owner-only delete. */
async function deleteSemester(req, res, next) {
  try {
    const result = await pool.query('DELETE FROM semester_records WHERE id = $1 AND user_id = $2 RETURNING id', [
      req.params.id,
      req.user.id,
    ]);
    if (!result.rows.length) return res.status(404).json({ error: 'Semester record not found.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { saveSemester, listSemesters, getSemester, updateSemester, deleteSemester };
