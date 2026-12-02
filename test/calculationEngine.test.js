const assert = require('node:assert/strict');
const test = require('node:test');
const {
  calculateCgpa,
  calculateCumulativeCgpa,
  computeSgpaFromScale,
} = require('../src/services/calculationEngine');
const { editSemesterSchema, sgpaCalculateSchema } = require('../src/utils/validators');

test('cumulative CGPA advances through semester results using the configured method', () => {
  const semesters = [
    { sgpa: 9, totalCredits: 3 },
    { sgpa: 8, totalCredits: 20 },
    { sgpa: 7, totalCredits: 10 },
  ];

  assert.deepEqual(
    calculateCumulativeCgpa(semesters).map((semester) => semester.cgpa),
    [9, 8.13, 7.788]
  );
  assert.deepEqual(
    calculateCumulativeCgpa(semesters, 'sgpa_average').map((semester) => semester.cgpa),
    [9, 8.5, 8]
  );
});

test('negative credits use signed weights and net credits must remain positive', () => {
  const gradeScale = new Map([
    ['A', { grade_letter: 'A', grade_point: 9, is_passing: true }],
    ['B', { grade_letter: 'B', grade_point: 8, is_passing: true }],
    ['F', { grade_letter: 'F', grade_point: 0, is_passing: false }],
    ['COMPLETE', { grade_letter: 'COMPLETE', grade_point: 0, is_passing: true }],
  ]);
  const result = computeSgpaFromScale([
    { subjectName: 'Positive credit course', credits: 6, gradeLetter: 'B' },
    { subjectName: 'Negative credit course', credits: -5, gradeLetter: 'A' },
  ], gradeScale);

  assert.equal(result.totalCredits, 1);
  assert.equal(result.earnedCredits, 1);
  assert.equal(result.sgpa, 3);
  assert.equal(result.subjects[1].credits, -5);
  assert.throws(
    () => computeSgpaFromScale([
      { subjectName: 'Only negative credits', credits: -5, gradeLetter: 'A' },
    ], gradeScale),
    /Net credits must be greater than zero/
  );
  const zeroCreditCompleted = computeSgpaFromScale([
    { subjectName: 'Non-credit subject', credits: 0, gradeLetter: 'COMPLETE' },
    { subjectName: 'Credit-bearing subject', credits: 3, gradeLetter: 'B' },
  ], gradeScale);
  assert.equal(zeroCreditCompleted.subjects[0].credits, 0);
  assert.equal(zeroCreditCompleted.totalCredits, 3);
  assert.equal(zeroCreditCompleted.earnedCredits, 3);
  assert.equal(zeroCreditCompleted.sgpa, 8);
  assert.equal(sgpaCalculateSchema.safeParse({
    regulationCode: 'R23',
    subjects: [{ subjectName: 'Non-credit subject', credits: 0, gradeLetter: 'COMPLETE' }],
  }).success, true);
  assert.equal(
    computeSgpaFromScale([
      { subjectName: 'Failed course', credits: -4, gradeLetter: 'F' },
      { subjectName: 'Passed course', credits: 3, gradeLetter: 'B' },
    ], gradeScale).subjects[0].credits,
    0
  );
});

test('failed grades always have zero credits and do not affect weighted SGPA or CGPA', () => {
  const gradeScale = new Map([
    ['F', { grade_letter: 'F', grade_point: 0, is_passing: false }],
    ['AB', { grade_letter: 'AB', grade_point: 0, is_passing: false }],
    ['A', { grade_letter: 'A', grade_point: 9, is_passing: true }],
  ]);

  const result = computeSgpaFromScale([
    { subjectName: 'Failed course', credits: 3, gradeLetter: 'F' },
    { subjectName: 'Absent course', credits: 3, gradeLetter: 'AB' },
    { subjectName: 'Passed course', credits: 3, gradeLetter: 'A' },
  ], gradeScale);

  assert.equal(result.subjects[0].credits, 0);
  assert.equal(result.subjects[1].credits, 0);
  assert.equal(result.failedCount, 2);
  assert.equal(result.sgpa, 9);
  assert.equal(result.totalCredits, 3);
  assert.equal(result.earnedCredits, 3);
  assert.equal(
    calculateCgpa([{ sgpa: result.sgpa, totalCredits: result.totalCredits }, { sgpa: 8, totalCredits: 20 }]),
    8.13
  );

  const zeroCreditFail = sgpaCalculateSchema.safeParse({
    regulationCode: 'R23',
    subjects: [{ subjectName: 'Failed course', credits: 0, gradeLetter: 'F' }],
  });
  assert.equal(zeroCreditFail.success, true);

  const negativeCredits = sgpaCalculateSchema.safeParse({
    regulationCode: 'R23',
    subjects: [{ subjectName: 'Adjusted course', credits: -5, gradeLetter: 'A' }],
  });
  const belowMinimum = sgpaCalculateSchema.safeParse({
    regulationCode: 'R23',
    subjects: [{ subjectName: 'Invalid course', credits: -5.01, gradeLetter: 'A' }],
  });
  assert.equal(negativeCredits.success, true);
  assert.equal(belowMinimum.success, false);
});

test('semester edits validate optional subject names and codes', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const edited = editSemesterSchema.safeParse({
    subjects: [{
      id,
      subjectName: '  Updated subject  ',
      subjectCode: '  CS101  ',
      credits: 3,
      gradeLetter: 'A',
    }],
  });
  const legacy = editSemesterSchema.safeParse({
    subjects: [{ id, credits: 3, gradeLetter: 'A' }],
  });
  const signedCredit = editSemesterSchema.safeParse({
    subjects: [{ id, credits: -4, gradeLetter: 'A' }],
  });
  const belowMinimum = editSemesterSchema.safeParse({
    subjects: [{ id, credits: -5.01, gradeLetter: 'A' }],
  });
  const minimumCredit = editSemesterSchema.safeParse({
    subjects: [{ id, credits: -5, gradeLetter: 'A' }],
  });
  const zeroCreditCompleted = editSemesterSchema.safeParse({
    subjects: [{ id, credits: 0, gradeLetter: 'COMPLETE' }],
  });

  assert.equal(edited.success, true);
  assert.equal(edited.data.subjects[0].subjectName, 'Updated subject');
  assert.equal(edited.data.subjects[0].subjectCode, 'CS101');
  assert.equal(legacy.success, true);
  assert.equal(signedCredit.success, true);
  assert.equal(minimumCredit.success, true);
  assert.equal(zeroCreditCompleted.success, true);
  assert.equal(belowMinimum.success, false);
});
