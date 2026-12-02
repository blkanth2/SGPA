const express = require('express');
const { z } = require('zod');
const { pool } = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { validateBody } = require('../utils/validators');

const router = express.Router();
router.use(requireAuth, requireAdmin);

router.get('/activity', async (req, res, next) => {
  try {
    const [summary, events, users] = await Promise.all([
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM users) AS total_users,
           (SELECT COUNT(DISTINCT actor_user_id)::int
            FROM admin_audit_events
            WHERE actor_user_id IS NOT NULL
              AND occurred_at >= now() - interval '30 days'
              AND event_type IN ('registered', 'login', 'semester_saved', 'semester_deleted', 'gradecard_download', 'resource_download')
           ) AS active_users_30d,
           (SELECT COUNT(*)::int
            FROM admin_audit_events
            WHERE event_type = 'login' AND occurred_at >= date_trunc('day', now())
           ) AS logins_today,
           (SELECT COUNT(*)::int
            FROM admin_audit_events
            WHERE event_type IN ('gradecard_download', 'resource_download')
           ) AS downloads,
           (SELECT COUNT(*)::int
            FROM admin_audit_events
            WHERE event_type = 'semester_deleted'
           ) AS semester_deletions`
      ),
      pool.query(
        `SELECT id, actor_name, actor_email, actor_roll_number, event_type, summary, occurred_at
         FROM admin_audit_events
         ORDER BY occurred_at DESC
         LIMIT 100`
      ),
      pool.query(
        `SELECT u.id, u.full_name, u.email, u.roll_number, u.is_active, u.created_at,
                (SELECT MAX(e.occurred_at)
                 FROM admin_audit_events e
                 WHERE e.actor_user_id = u.id AND e.event_type = 'login') AS last_login_at
         FROM users u
         ORDER BY u.created_at DESC
         LIMIT 100`
      ),
    ]);

    res.json({
      summary: summary.rows[0],
      events: events.rows,
      users: users.rows,
    });
  } catch (err) {
    next(err);
  }
});

const gradeRowSchema = z.object({
  gradeLetter: z.string().trim().min(1).max(20),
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
