const assert = require('node:assert/strict');
const test = require('node:test');
const { createNoteSchema } = require('../src/controllers/notes.controller');

const baseNote = {
  regulationCode: 'R23',
  subjectCode: 'CS101',
  subjectName: 'Programming',
  title: 'Unit 1',
};

test('study notes default to the notes resource category', () => {
  const parsed = createNoteSchema.safeParse(baseNote);

  assert.equal(parsed.success, true);
  assert.equal(parsed.data.resourceType, 'notes');
});

test('previous question papers require a semester and retain exam-session metadata', () => {
  const missingSemester = createNoteSchema.safeParse({
    ...baseNote,
    resourceType: 'question_paper',
  });
  const validPaper = createNoteSchema.safeParse({
    ...baseNote,
    resourceType: 'question_paper',
    semesterNumber: '6',
    examSession: 'November 2025',
  });

  assert.equal(missingSemester.success, false);
  assert.equal(validPaper.success, true);
  assert.equal(validPaper.data.semesterNumber, 6);
});
