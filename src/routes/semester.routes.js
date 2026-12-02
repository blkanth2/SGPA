const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { saveSemesterSchema, updateSemesterSchema, validateBody } = require('../utils/validators');
const { saveSemester, listSemesters, getSemester, updateSemester, deleteSemester } = require('../controllers/semester.controller');

const router = express.Router();

router.use(requireAuth); // every route below requires a logged-in user

router.post('/', validateBody(saveSemesterSchema), saveSemester);
router.get('/', listSemesters);
router.get('/:id', getSemester);
router.patch('/:id', validateBody(updateSemesterSchema), updateSemester);
router.delete('/:id', deleteSemester);

module.exports = router;
