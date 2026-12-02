const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { downloadGradeCard } = require('../controllers/gradecard.controller');

const router = express.Router();
router.use(requireAuth);

router.get('/:id/pdf', downloadGradeCard);

module.exports = router;
