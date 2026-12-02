const multer = require('multer');
const path = require('path');

const ALLOWED_TYPES = new Map([
  ['.pdf', 'application/pdf'],
  ['.doc', 'application/msword'],
  ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
]);

const noteUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_TYPES.get(extension) !== file.mimetype) {
      const error = new Error('Only PDF, DOC, or DOCX files are allowed.');
      error.statusCode = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

module.exports = { noteUpload };
