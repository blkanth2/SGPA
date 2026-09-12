const express = require('express');
const { pool } = require('../config/db');

const router = express.Router();

// Public: list all active regulations (used to populate dropdowns at registration & calculator).
router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT code, display_name, total_semesters, cgpa_formula, percentage_formula
       FROM regulations WHERE is_active = TRUE ORDER BY code`
    );
    res.json({ regulations: result.rows });
  } catch (err) {
    next(err);
  }
});

// Public: full grade scale + semester labels for one regulation, e.g. GET /api/regulations/R20
router.get('/:code', async (req, res, next) => {
  try {
    const regRes = await pool.query('SELECT * FROM regulations WHERE code = $1 AND is_active = TRUE', [
      req.params.code.toUpperCase(),
    ]);
    if (!regRes.rows.length) return res.status(404).json({ error: 'Regulation not found.' });
    const regulation = regRes.rows[0];

    const scaleRes = await pool.query(
      'SELECT grade_letter, grade_point, is_passing FROM regulation_grade_scale WHERE regulation_id = $1 ORDER BY display_order',
      [regulation.id]
    );
    const semRes = await pool.query(
      'SELECT semester_number, label FROM regulation_semesters WHERE regulation_id = $1 ORDER BY semester_number',
      [regulation.id]
    );

    res.json({
      code: regulation.code,
      displayName: regulation.display_name,
      totalSemesters: regulation.total_semesters,
      cgpaFormula: regulation.cgpa_formula,
      percentageFormula: regulation.percentage_formula,
      gradeScale: scaleRes.rows.map((r) => ({
        letter: r.grade_letter,
        points: Number(r.grade_point),
        isPassing: r.is_passing,
      })),
      semesters: semRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
