const express = require('express');
const { z } = require('zod');
const { pool } = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { validateBody } = require('../utils/validators');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const gradeRowSchema = z.object({
  gradeLetter: z.string().min(1).max(5),
  gradePoint: z.coerce.number().min(0).max(10),
  isPassing: z.boolean(),
});

const newRegulationSchema = z.object({
  code: z.string().trim().min(2).max(20),
  displayName: z.string().trim().min(2).max(120),
  totalSemesters: z.coerce.number().int().min(1).max(12).default(8),
  cgpaFormula: z.enum(['credit_weighted', 'sgpa_average']).default('credit_weighted'),
  percentageFormula: z.string().default('cgpa_minus_0_75_times_10'),
  notes: z.string().optional(),
  gradeScale: z.array(gradeRowSchema).min(1),
});

/**
 * POST /api/admin/regulations
 * Lets an admin add a brand-new regulation (e.g. a future "R27") entirely
 * through data — no code deploy required. This is the mechanism referenced
 * throughout the calculation engine as "not hardcoded".
 */
router.post('/regulations', validateBody(newRegulationSchema), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { code, displayName, totalSemesters, cgpaFormula, percentageFormula, notes, gradeScale } = req.validated;

    await client.query('BEGIN');
    const existing = await client.query('SELECT id FROM regulations WHERE code = $1', [code.toUpperCase()]);
    if (existing.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Regulation "${code}" already exists.` });
    }

    const inserted = await client.query(
      `INSERT INTO regulations (code, display_name, total_semesters, cgpa_formula, percentage_formula, notes)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [code.toUpperCase(), displayName, totalSemesters, cgpaFormula, percentageFormula, notes || null]
    );
    const regulationId = inserted.rows[0].id;

    let order = 0;
    for (const g of gradeScale) {
      await client.query(
        `INSERT INTO regulation_grade_scale (regulation_id, grade_letter, grade_point, display_order, is_passing)
         VALUES ($1,$2,$3,$4,$5)`,
        [regulationId, g.gradeLetter.toUpperCase(), g.gradePoint, order++, g.isPassing]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, regulationId });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

router.patch('/regulations/:code/deactivate', async (req, res, next) => {
  try {
    await pool.query('UPDATE regulations SET is_active = FALSE WHERE code = $1', [req.params.code.toUpperCase()]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
