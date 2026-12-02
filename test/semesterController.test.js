const assert = require('node:assert/strict');
const test = require('node:test');
const { getStoredSemesterFallback } = require('../src/controllers/semester.controller');

test('invalid saved credits use stored totals and preserve editable subject values', () => {
  const result = getStoredSemesterFallback(
    { sgpa: '8.158', total_credits: '19.00', earned_credits: '19.00' },
    [{
      id: '00000000-0000-4000-8000-000000000001',
      subjectName: 'Research Methodology and IPR',
      subjectCode: 'RMI',
      credits: '-6.00',
      gradeLetter: 'COMPLETE',
    }],
    new Map([['COMPLETE', { grade_point: '0', is_passing: true }]])
  );

  assert.equal(result.sgpa, 8.158);
  assert.equal(result.totalCredits, 19);
  assert.equal(result.subjects[0].credits, -6);
  assert.equal(result.subjects[0].id, '00000000-0000-4000-8000-000000000001');
  assert.equal(result.failedCount, 0);
});

test('stored totals are not used to hide unrelated invalid subject data', () => {
  const result = getStoredSemesterFallback(
    { sgpa: '8.158', total_credits: '19.00', earned_credits: '19.00' },
    [{ subjectName: '', credits: '-5.00', gradeLetter: 'INVALID' }],
    new Map([['COMPLETE', { grade_point: '0', is_passing: true }]])
  );

  assert.equal(result, null);
});

test('stored totals keep semesters readable when a saved grade is absent from the current scale', () => {
  const result = getStoredSemesterFallback(
    { sgpa: '8.158', total_credits: '19.00', earned_credits: '19.00' },
    [
      { subjectName: 'Course One', credits: '3.00', gradeLetter: 'A' },
      { subjectName: 'Course Two', credits: '3.00', gradeLetter: 'F' },
      { subjectName: 'Universal Human Values', credits: '2.00', gradeLetter: 'S' },
    ],
    new Map([
      ['A', { grade_point: '8', is_passing: true }],
      ['F', { grade_point: '0', is_passing: false }],
    ])
  );

  assert.equal(result.sgpa, 8.158);
  assert.equal(result.totalCredits, 19);
  assert.equal(result.earnedCredits, 19);
  assert.equal(result.failedCount, 1);
  assert.equal(result.subjects[2].gradeLetter, 'S');
  assert.equal(result.subjects[2].gradePoint, undefined);
});

test('stored totals keep semesters readable when all saved subjects are non-passing', () => {
  const result = getStoredSemesterFallback(
    { sgpa: '0.000', total_credits: '4.00', earned_credits: '0.00' },
    [
      { subjectName: 'Course One', credits: '2.00', gradeLetter: 'F' },
      { subjectName: 'Course Two', credits: '2.00', gradeLetter: 'F' },
    ],
    new Map([['F', { grade_point: '0', is_passing: false }]])
  );

  assert.equal(result.sgpa, 0);
  assert.equal(result.totalCredits, 4);
  assert.equal(result.earnedCredits, 0);
  assert.equal(result.failedCount, 2);
});

test('stored totals are used when valid negative credits leave no positive net', () => {
  const result = getStoredSemesterFallback(
    { sgpa: '8.250', total_credits: '4.00', earned_credits: '4.00' },
    [
      { subjectName: 'Course One', credits: '-3.00', gradeLetter: 'A' },
      { subjectName: 'Course Two', credits: '2.00', gradeLetter: 'A' },
    ],
    new Map([['A', { grade_point: '8', is_passing: true }]])
  );

  assert.equal(result.sgpa, 8.25);
  assert.equal(result.totalCredits, 4);
  assert.equal(result.subjects[0].credits, -3);
});
