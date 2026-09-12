const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { saveSemesterSchema, validateBody } = require('../utils/validators');
const { saveSemester, listSemesters, getSemester, updateSemester, deleteSemester } = require('../controllers/semester.controller');

const router = express.Router();

router.use(requireAuth); // every route below requires a logged-in user

router.post('/', validateBody(saveSemesterSchema), saveSemester);
router.get('/', listSemesters);
router.get('/:id', getSemester);
router.patch('/:id', validateBody(saveSemesterSchema.pick({ subjects: true })), updateSemester);
router.delete('/:id', deleteSemester);

module.exports = router;
