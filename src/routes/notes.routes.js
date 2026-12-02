const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { noteUpload } = require('../middleware/noteUpload');
const { listNotes, createNote, downloadNote, viewNote } = require('../controllers/notes.controller');

const router = express.Router();

router.get('/', listNotes);
router.get('/:id/download', requireAuth, downloadNote);
router.get('/:id/view', viewNote);
router.post('/', requireAuth, requireAdmin, noteUpload.single('file'), createNote);

module.exports = router;
