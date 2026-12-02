const express = require('express');
const { pool } = require('../config/db');
const { sgpaCalculateSchema, validateBody } = require('../utils/validators');
const { calculateSgpa, calculateCgpa, convertCgpaToPercentage, ValidationError } = require('../services/calculationEngine');

const router = express.Router();

async function regulationIdFromCode(code) {
  const r = await pool.query('SELECT id FROM regulations WHERE code = $1 AND is_active = TRUE', [code.toUpperCase()]);
  if (!r.rows.length) throw new ValidationError(`Unknown regulation "${code}".`);
  return r.rows[0].id;
}

// POST /api/calculate/sgpa — quick calculate, no save, no login required.
router.post('/sgpa', validateBody(sgpaCalculateSchema), async (req, res, next) => {
  try {
    const { regulationCode, subjects } = req.validated;
    const regulationId = await regulationIdFromCode(regulationCode);
    const result = await calculateSgpa({ regulationId, subjects });
    res.json(result);
  } catch (err) {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    next(err);
  }
});

// POST /api/calculate/cgpa — compute CGPA from an ad-hoc list of semester SGPAs (no login needed).
// Body: { method: 'credit_weighted'|'sgpa_average', semesters: [{ sgpa, totalCredits }] }
router.post('/cgpa', async (req, res, next) => {
  try {
    const { method = 'credit_weighted', semesters } = req.body;
    const cgpa = calculateCgpa(semesters, method);
    res.json({ cgpa, percentage: convertCgpaToPercentage(cgpa) });
  } catch (err) {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    next(err);
  }
});

module.exports = router;
