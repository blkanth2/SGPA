const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const { pool } = require('../config/db');
const { recordAuditEvent } = require('../utils/auditLog');

const NOTES_DIR = path.join(__dirname, '..', '..', 'storage', 'notes');

const createNoteSchema = z.object({
  resourceType: z.enum(['notes', 'question_paper']).default('notes'),
  regulationCode: z.string().trim().min(2).max(20),
  semesterNumber: z.coerce.number().int().min(1).max(12).optional(),
  examSession: z.string().trim().max(80).optional().or(z.literal('')),
  subjectCode: z.string().trim().max(30).optional().or(z.literal('')),
  subjectName: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(500).optional().or(z.literal('')),
}).superRefine((note, context) => {
  if (note.resourceType === 'question_paper' && note.semesterNumber == null) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['semesterNumber'],
      message: 'Select a semester for the question paper.',
    });
  }
});

function isValidFileContent(file) {
  const header = file.buffer.subarray(0, 8);
  switch (path.extname(file.originalname).toLowerCase()) {
    case '.pdf':
      return header.subarray(0, 5).toString() === '%PDF-';
    case '.doc':
      return header.toString('hex') === 'd0cf11e0a1b11ae1';
    case '.docx':
      return header.subarray(0, 4).toString('hex') === '504b0304';
    default:
      return false;
  }
}

function cleanOriginalFilename(filename) {
  return path
    .basename(filename.replace(/\\/g, '/'))
    .replace(/[\u0000-\u001f\u007f"]/g, '_')
    .slice(0, 255);
}

function formatNote(row) {
  return {
    id: row.id,
    regulationCode: row.regulation_code,
    subjectCode: row.subject_code,
    subjectName: row.subject_name,
    title: row.title,
    description: row.description,
    resourceType: row.resource_type || 'notes',
    semesterNumber: row.semester_number == null ? null : Number(row.semester_number),
    examSession: row.exam_session,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    uploadedAt: row.created_at,
  };
}

async function listNotes(req, res, next) {
  const resourceType = req.query.type || 'notes';
  if (!['notes', 'question_paper'].includes(resourceType)) {
    return res.status(400).json({ error: 'Select a valid study resource type.' });
  }

  try {
    const result = await pool.query(
      `SELECT n.id, r.code AS regulation_code, n.subject_code, n.subject_name,
              n.title, n.description, n.resource_type, n.semester_number,
              n.exam_session, n.original_filename, n.mime_type,
              n.file_size, n.created_at
       FROM study_notes n
       JOIN regulations r ON r.id = n.regulation_id
       WHERE r.is_active = TRUE AND n.resource_type = $1
       ORDER BY r.code, n.semester_number NULLS LAST, lower(n.subject_name), n.created_at DESC`,
      [resourceType]
    );
    res.json({ notes: result.rows.map(formatNote) });
  } catch (err) {
    next(err);
  }
}

async function createNote(req, res, next) {
  const parsed = createNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Validation failed.',
      details: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  if (!req.file) return res.status(400).json({ error: 'Choose a file to upload.' });
  if (!isValidFileContent(req.file)) {
    return res.status(400).json({ error: 'The file contents do not match its PDF, DOC, or DOCX type.' });
  }
  if (parsed.data.resourceType === 'question_paper' && req.file.mimetype !== 'application/pdf') {
    return res.status(400).json({ error: 'Previous question papers must be uploaded as PDF files.' });
  }

  const {
    resourceType,
    regulationCode,
    semesterNumber,
    examSession,
    subjectCode,
    subjectName,
    title,
    description,
  } = parsed.data;
  const regulation = await pool.query(
    'SELECT id FROM regulations WHERE code = $1 AND is_active = TRUE',
    [regulationCode.toUpperCase()]
  ).catch(next);
  if (!regulation) return;
  if (!regulation.rows.length) {
    return res.status(400).json({ error: 'Select an active regulation.' });
  }

  const extension = path.extname(req.file.originalname).toLowerCase();
  const storedFilename = `${crypto.randomUUID()}${extension}`;
  const originalFilename = cleanOriginalFilename(req.file.originalname);
  const filePath = path.join(NOTES_DIR, storedFilename);

  try {
    await fs.promises.mkdir(NOTES_DIR, { recursive: true });
    await fs.promises.writeFile(filePath, req.file.buffer, { flag: 'wx' });
  } catch (err) {
    return next(err);
  }

  let inserted;
  try {
    inserted = await pool.query(
      `INSERT INTO study_notes
         (regulation_id, resource_type, semester_number, exam_session,
          subject_code, subject_name, title, description,
          original_filename, stored_filename, mime_type, file_size, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id, subject_code, subject_name, title, description,
                 resource_type, semester_number, exam_session,
                 original_filename, mime_type, file_size, created_at`,
      [
        regulation.rows[0].id,
        resourceType,
        resourceType === 'question_paper' ? semesterNumber : null,
        resourceType === 'question_paper' ? examSession || null : null,
        subjectCode || null,
        subjectName,
        title,
        description || null,
        originalFilename,
        storedFilename,
        req.file.mimetype,
        req.file.size,
        req.user.id,
      ]
    );
  } catch (err) {
    try {
      await fs.promises.unlink(filePath);
    } catch (cleanupError) {
      console.error('Could not remove a notes file after its database insert failed:', cleanupError);
    }
    return next(err);
  }

  res.status(201).json({
    note: formatNote({
      ...inserted.rows[0],
      regulation_code: regulationCode.toUpperCase(),
    }),
  });
}

async function downloadNote(req, res, next) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(404).json({ error: 'Notes file not found.' });
  }

  try {
    const result = await pool.query(
      `SELECT n.stored_filename, n.original_filename, n.title, n.resource_type,
              n.semester_number, r.code AS regulation_code
       FROM study_notes n
       JOIN regulations r ON r.id = n.regulation_id
       WHERE n.id = $1`,
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Notes file not found.' });

    const note = result.rows[0];
    const filePath = path.join(NOTES_DIR, path.basename(note.stored_filename));
    try {
      await fs.promises.access(filePath, fs.constants.R_OK);
    } catch (err) {
      if (err.code === 'ENOENT') return res.status(404).json({ error: 'Notes file is unavailable.' });
      throw err;
    }
    const resourceLabel = note.resource_type === 'question_paper' ? 'question paper' : 'study notes';
    const semesterLabel = note.semester_number ? `, semester ${note.semester_number}` : '';
    await recordAuditEvent(
      req.user.id,
      'resource_download',
      `Downloaded ${resourceLabel}: ${note.title} (${note.regulation_code}${semesterLabel}).`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(filePath, note.original_filename, (err) => {
      if (!err) return;
      if (res.headersSent) return next(err);
      if (err.code === 'ENOENT') return res.status(404).json({ error: 'Notes file is unavailable.' });
      next(err);
    });
  } catch (err) {
    next(err);
  }
}

async function viewNote(req, res, next) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(404).json({ error: 'Notes file not found.' });
  }

  try {
    const result = await pool.query(
      'SELECT stored_filename, mime_type FROM study_notes WHERE id = $1',
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Notes file not found.' });
    if (result.rows[0].mime_type !== 'application/pdf') {
      return res.status(415).json({ error: 'Preview is available for PDF notes only.' });
    }

    const note = result.rows[0];
    const filePath = path.join(NOTES_DIR, path.basename(note.stored_filename));
    const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:4000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);

    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${allowedOrigins.join(' ')}`);
    res.sendFile(filePath, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    }, (err) => {
      if (!err) return;
      if (res.headersSent) return next(err);
      if (err.code === 'ENOENT') return res.status(404).json({ error: 'Notes file is unavailable.' });
      next(err);
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { listNotes, createNote, createNoteSchema, downloadNote, viewNote };
