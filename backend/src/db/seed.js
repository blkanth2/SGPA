/**
 * Seeds the `regulations` + `regulation_grade_scale` + `regulation_semesters`
 * tables. This is the ONLY place regulation data lives — the calculation
 * engine (services/calculationEngine.js) never hardcodes a grade table.
 *
 * To add a brand-new regulation later (e.g. "R27"), you do NOT touch any
 * calculation code — just add an entry to REGULATIONS below and re-run
 * `npm run seed`, or insert rows via the admin API (routes/admin.routes.js).
 */
const { pool } = require('../config/db');

// JNTU grade patterns used by different batches/regulations.
// 1) Modern/credit-based scale: O, A+, A, B+, B, C, D, F, AB
// 2) Legacy/older scale from the sample grade card: S, A, B, C, D, E, F, AB
// These are stored as data and can be changed per regulation without touching the calculation logic.
const MODERN_SCALE = [
  { grade_letter: 'O',  grade_point: 10, is_passing: true },
  { grade_letter: 'A+', grade_point: 9,  is_passing: true },
  { grade_letter: 'A',  grade_point: 8,  is_passing: true },
  { grade_letter: 'B+', grade_point: 7,  is_passing: true },
  { grade_letter: 'B',  grade_point: 6,  is_passing: true },
  { grade_letter: 'C',  grade_point: 5,  is_passing: true },
  { grade_letter: 'D',  grade_point: 4,  is_passing: true },
  { grade_letter: 'F',  grade_point: 0,  is_passing: false },
  { grade_letter: 'AB', grade_point: 0,  is_passing: false },
];

const LEGACY_SCALE = [
  { grade_letter: 'S',  grade_point: 10, is_passing: true },
  { grade_letter: 'A',  grade_point: 9,  is_passing: true },
  { grade_letter: 'B',  grade_point: 8,  is_passing: true },
  { grade_letter: 'C',  grade_point: 7,  is_passing: true },
  { grade_letter: 'D',  grade_point: 6,  is_passing: true },
  { grade_letter: 'E',  grade_point: 5,  is_passing: true },
  { grade_letter: 'F',  grade_point: 0,  is_passing: false },
  { grade_letter: 'AB', grade_point: 0,  is_passing: false },
];

const REGULATIONS = [
  {
    code: 'R16',
    display_name: 'JNTU Regulation R16',
    total_semesters: 8,
    cgpa_formula: 'credit_weighted',
    percentage_formula: 'cgpa_minus_0_75_times_10',
    notes: 'Legacy regulation. Grade scale editable by admins if a college variant differs.',
    scale: MODERN_SCALE,
  },
  {
    code: 'R19',
    display_name: 'JNTU Regulation R19',
    total_semesters: 8,
    cgpa_formula: 'credit_weighted',
    percentage_formula: 'cgpa_minus_0_75_times_10',
    notes: null,
    scale: MODERN_SCALE,
  },
  {
    code: 'R20',
    display_name: 'JNTU Regulation R20',
    total_semesters: 8,
    cgpa_formula: 'credit_weighted',
    percentage_formula: 'cgpa_minus_0_75_times_10',
    notes: null,
    scale: LEGACY_SCALE,
  },
  {
    code: 'R23',
    display_name: 'JNTU Regulation R23',
    total_semesters: 8,
    cgpa_formula: 'credit_weighted',
    percentage_formula: 'cgpa_minus_0_75_times_10',
    notes: null,
    scale: LEGACY_SCALE,
  },
  // --- Add future regulations here, e.g.: ---
  // {
  //   code: 'R27',
  //   display_name: 'JNTU Regulation R27',
  //   total_semesters: 8,
  //   cgpa_formula: 'credit_weighted',
  //   percentage_formula: 'cgpa_minus_0_75_times_10',
  //   scale: STANDARD_SCALE, // or a custom array of {grade_letter, grade_point, is_passing}
  // },
];

function semesterLabels(total) {
  const years = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  const labels = [];
  for (let i = 1; i <= total; i++) {
    const year = years[Math.ceil(i / 2) - 1] || String(Math.ceil(i / 2));
    const half = i % 2 === 1 ? 'I' : 'II';
    labels.push(`${year} Year ${half} Semester`);
  }
  return labels;
}

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const reg of REGULATIONS) {
      const existing = await client.query('SELECT id FROM regulations WHERE code = $1', [reg.code]);
      let regulationId;
      if (existing.rows.length) {
        regulationId = existing.rows[0].id;
        await client.query(
          `UPDATE regulations SET display_name=$1, total_semesters=$2, cgpa_formula=$3, percentage_formula=$4, notes=$5
           WHERE id=$6`,
          [reg.display_name, reg.total_semesters, reg.cgpa_formula, reg.percentage_formula, reg.notes, regulationId]
        );
      } else {
        const inserted = await client.query(
          `INSERT INTO regulations (code, display_name, total_semesters, cgpa_formula, percentage_formula, notes)
           VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [reg.code, reg.display_name, reg.total_semesters, reg.cgpa_formula, reg.percentage_formula, reg.notes]
        );
        regulationId = inserted.rows[0].id;
      }

      // Replace grade scale for this regulation (idempotent re-seed)
      await client.query('DELETE FROM regulation_grade_scale WHERE regulation_id = $1', [regulationId]);
      let order = 0;
      for (const g of reg.scale) {
        await client.query(
          `INSERT INTO regulation_grade_scale (regulation_id, grade_letter, grade_point, display_order, is_passing)
           VALUES ($1,$2,$3,$4,$5)`,
          [regulationId, g.grade_letter, g.grade_point, order++, g.is_passing]
        );
      }

      // Replace semester labels
      await client.query('DELETE FROM regulation_semesters WHERE regulation_id = $1', [regulationId]);
      const labels = semesterLabels(reg.total_semesters);
      for (let i = 0; i < labels.length; i++) {
        await client.query(
          `INSERT INTO regulation_semesters (regulation_id, semester_number, label) VALUES ($1,$2,$3)`,
          [regulationId, i + 1, labels[i]]
        );
      }
      console.log(`Seeded regulation ${reg.code}`);
    }
    await client.query('COMMIT');
    console.log('✅ Seed complete.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
