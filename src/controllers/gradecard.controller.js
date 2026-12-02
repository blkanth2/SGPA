const { pool } = require('../config/db');
const { renderSemesterGradeCard } = require('../services/pdfService');
const { calculateSgpa, convertCgpaToPercentage } = require('../services/calculationEngine');
const { recordAuditEvent } = require('../utils/auditLog');

async function downloadGradeCard(req, res, next) {
  try {
    const recRes = await pool.query(
      `SELECT sr.*, r.percentage_formula, r.code AS regulation_code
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
    const result = await calculateSgpa({
      regulationId: record.regulation_id,
      subjects: subjectsRes.rows.map((subject) => ({
        subjectCode: subject.subject_code,
        subjectName: subject.subject_name,
        credits: Number(subject.credits),
        gradeLetter: subject.grade_letter,
      })),
    });

    const userRes = await pool.query('SELECT full_name, roll_number, college_name, branch FROM users WHERE id = $1', [
      req.user.id,
    ]);
    const student = userRes.rows[0];

    await recordAuditEvent(
      req.user.id,
      'gradecard_download',
      `Requested a grade card for semester ${record.semester_number} (${record.regulation_code}).`
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="GradeCard_Sem${record.semester_number}_${student.roll_number}.pdf"`
    );

    await renderSemesterGradeCard(res, {
      student: {
        fullName: student.full_name,
        rollNumber: student.roll_number,
        collegeName: student.college_name,
        branch: student.branch,
      },
      semester: { number: record.semester_number, label: record.semester_label, academicYear: record.academic_year },
      subjects: result.subjects,
      result: {
        sgpa: result.sgpa,
        totalCredits: result.totalCredits,
        earnedCredits: result.earnedCredits,
        percentage: convertCgpaToPercentage(result.sgpa, record.percentage_formula),
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { downloadGradeCard };
