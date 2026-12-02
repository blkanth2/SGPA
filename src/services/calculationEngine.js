/**
 * Calculation engine for SGPA / CGPA.
 *
 * IMPORTANT: This file contains NO hardcoded grade tables and NO
 * hardcoded regulation names. Every regulation's grading scale and
 * CGPA formula is loaded from the database (regulations +
 * regulation_grade_scale tables). This is what lets the app support
 * R16/R19/R20/R23/R24/R25 today and any future regulation tomorrow without a
 * code change — see src/db/seed.js to add new regulations as data.
 */
const { pool } = require('../config/db');

class ValidationError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

/** Load a regulation plus its grade scale, keyed by uppercase grade letter. */
async function loadRegulation(regulationId) {
  const regRes = await pool.query('SELECT * FROM regulations WHERE id = $1 AND is_active = TRUE', [regulationId]);
  if (!regRes.rows.length) {
    throw new ValidationError('Unknown or inactive regulation.');
  }
  const regulation = regRes.rows[0];

  const scaleRes = await pool.query(
    'SELECT grade_letter, grade_point, is_passing FROM regulation_grade_scale WHERE regulation_id = $1 ORDER BY display_order',
    [regulationId]
  );
  if (!scaleRes.rows.length) {
    throw new ValidationError('This regulation has no grade scale configured yet.');
  }

  const scaleMap = new Map();
  scaleRes.rows.forEach((row) => scaleMap.set(row.grade_letter.toUpperCase(), row));

  return { regulation, scale: scaleRes.rows, scaleMap };
}

/**
 * Compute SGPA for a list of subjects against a given regulation's scale.
 * subjects: [{ subjectName, subjectCode, credits, gradeLetter }]
 */
function computeSgpaFromScale(subjects, scaleMap) {
  if (!Array.isArray(subjects) || subjects.length === 0) {
    throw new ValidationError('At least one subject is required.');
  }

  let totalCredits = 0;
  let earnedCredits = 0; // credits from passing subjects only
  let weightedPoints = 0;
  let failedCount = 0;
  const resolvedSubjects = [];

  for (const [idx, s] of subjects.entries()) {
    const credits = Number(s.credits);
    const letter = String(s.gradeLetter || '').trim().toUpperCase();

    if (!s.subjectName || !s.subjectName.trim()) {
      throw new ValidationError(`Subject #${idx + 1}: subject name is required.`);
    }
    if (!Number.isFinite(credits) || credits < -5 || credits > 20) {
      throw new ValidationError(`Subject "${s.subjectName}": credits must be between -5 and 20.`);
    }
    const gradeRow = scaleMap.get(letter);
    if (!gradeRow) {
      const validLetters = Array.from(scaleMap.keys()).join(', ');
      throw new ValidationError(
        `Subject "${s.subjectName}": grade "${s.gradeLetter}" is not valid for this regulation. Valid grades: ${validLetters}`
      );
    }

    const gradePoint = Number(gradeRow.grade_point);
    if (gradeRow.is_passing) {
      totalCredits += credits;
      weightedPoints += credits * gradePoint;
      earnedCredits += credits;
    } else {
      failedCount += 1;
    }

    resolvedSubjects.push({
      subjectName: s.subjectName.trim(),
      subjectCode: s.subjectCode ? s.subjectCode.trim() : null,
      credits: gradeRow.is_passing ? credits : 0,
      gradeLetter: letter,
      gradePoint,
      isPassing: gradeRow.is_passing,
    });
  }

  if (totalCredits <= 0) {
    throw new ValidationError('Net credits must be greater than zero after applying negative credits.');
  }
  const sgpa = weightedPoints / totalCredits;

  return {
    sgpa: roundTo(sgpa, 3),
    totalCredits: roundTo(totalCredits, 2),
    earnedCredits: roundTo(earnedCredits, 2),
    failedCount,
    subjects: resolvedSubjects,
  };
}

/** Public: calculate SGPA for one semester given a regulationId + subjects. */
async function calculateSgpa({ regulationId, subjects }) {
  const { scaleMap } = await loadRegulation(regulationId);
  return computeSgpaFromScale(subjects, scaleMap);
}

/**
 * Public: calculate CGPA across multiple saved semesters.
 * semesters: [{ sgpa, totalCredits }] as stored in semester_records,
 * or with earnedCredits/gradePoints if computing from raw subjects.
 * method: 'credit_weighted' | 'sgpa_average'
 */
function calculateCgpa(semesters, method = 'credit_weighted') {
  if (!Array.isArray(semesters) || semesters.length === 0) {
    throw new ValidationError('No semester records to calculate CGPA from.');
  }

  if (method === 'sgpa_average') {
    const avg = semesters.reduce((sum, s) => sum + Number(s.sgpa), 0) / semesters.length;
    return roundTo(avg, 3);
  }

  // credit_weighted (JNTU standard): sum(SGPA_i * credits_i) / sum(credits_i)
  let totalCredits = 0;
  let weighted = 0;
  for (const s of semesters) {
    const credits = Number(s.totalCredits);
    totalCredits += credits;
    weighted += Number(s.sgpa) * credits;
  }
  if (totalCredits <= 0) {
    throw new ValidationError('Net credits must be greater than zero to calculate CGPA.');
  }
  return roundTo(weighted / totalCredits, 3);
}

function calculateCumulativeCgpa(semesters, method = 'credit_weighted') {
  return semesters.map((semester, index) => ({
    ...semester,
    cgpa: calculateCgpa(semesters.slice(0, index + 1), method),
  }));
}

/**
 * Approximate percentage conversion. JNTU colleges commonly use
 * Percentage = (CGPA - 0.75) * 10, but this varies by college/notification,
 * so it is configurable per regulation (percentage_formula column) and
 * always labeled as an approximation in the UI.
 */
function convertCgpaToPercentage(cgpa, formula = 'cgpa_minus_0_75_times_10') {
  switch (formula) {
    case 'cgpa_minus_0_75_times_10':
      return roundTo((Number(cgpa) - 0.75) * 10, 2);
    case 'cgpa_times_10':
      return roundTo(Number(cgpa) * 10, 2);
    default:
      return null;
  }
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

module.exports = {
  ValidationError,
  loadRegulation,
  computeSgpaFromScale,
  calculateSgpa,
  calculateCgpa,
  calculateCumulativeCgpa,
  convertCgpaToPercentage,
  roundTo,
};
