const assert = require('node:assert/strict');
const test = require('node:test');
const {
  sgpaCalculateSchema,
  saveSemesterSchema,
  updateSemesterSchema,
  profileUpdateSchema,
} = require('../src/utils/validators');

const completedSubject = {
  subjectName: 'Audit Course',
  subjectCode: '',
  credits: 1,
  gradeLetter: 'COMPLETED',
};

test('long regulation grade labels are accepted for calculation and semester records', () => {
  assert.equal(sgpaCalculateSchema.safeParse({
    regulationCode: 'R23',
    subjects: [completedSubject],
  }).success, true);

  assert.equal(saveSemesterSchema.safeParse({
    regulationCode: 'R23',
    semesterNumber: 1,
    subjects: [completedSubject],
  }).success, true);

  assert.equal(updateSemesterSchema.safeParse({
    subjects: [{
      ...completedSubject,
      id: '00000000-0000-4000-8000-000000000001',
    }],
  }).success, true);
});

test('profile updates accept valid roll numbers and reject invalid formats', () => {
  assert.equal(profileUpdateSchema.safeParse({ rollNumber: '24A51A6103' }).success, true);
  assert.equal(profileUpdateSchema.safeParse({ fullName: 'Updated name' }).success, true);
  assert.equal(profileUpdateSchema.safeParse({ rollNumber: '24A 51' }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ rollNumber: 'ABC12' }).success, false);
});
