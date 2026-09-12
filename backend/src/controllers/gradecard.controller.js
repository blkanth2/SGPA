const { pool } = require('../config/db');
const { renderSemesterGradeCard } = require('../services/pdfService');
const { calculateCgpa, convertCgpaToPercentage } = require('../services/calculationEngine');

async function downloadGradeCard(req, res, next) {
  try {
    const recRes = await pool.query(
      `SELECT sr.*, r.code AS regulation_code, r.percentage_formula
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

    const userRes = await pool.query(
      `SELECT full_name, roll_number, college_name, branch, cgpa_method FROM users WHERE id = $1`,
      [req.user.id]
    );
    const student = userRes.rows[0];

    const allSemesters = await pool.query(
      `SELECT sr.sgpa, sr.total_credits, sr.earned_credits
       FROM semester_records sr
       WHERE sr.user_id = $1
       ORDER BY sr.semester_number ASC`,
      [req.user.id]
    );

    const cgpa = allSemesters.rows.length
      ? calculateCgpa(allSemesters.rows.map((s) => ({ sgpa: Number(s.sgpa), totalCredits: Number(s.total_credits) })), student.cgpa_method || 'credit_weighted')
      : Number(record.sgpa);
    const percentage = convertCgpaToPercentage(cgpa, record.percentage_formula || 'cgpa_minus_0_75_times_10');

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
      regulation: { code: record.regulation_code },
      semester: { number: record.semester_number, label: record.semester_label, academicYear: record.academic_year },
      subjects: subjectsRes.rows.map((s) => ({
        subjectCode: s.subject_code,
        subjectName: s.subject_name,
        credits: Number(s.credits),
        gradeLetter: s.grade_letter,
        gradePoint: Number(s.grade_point),
      })),
      result: {
        sgpa: Number(record.sgpa),
        totalCredits: Number(record.total_credits),
        earnedCredits: Number(record.earned_credits),
        cgpa,
        percentage,
      },
      regulation: record.regulation_code,
      verificationCode: record.verification_code,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { downloadGradeCard };
