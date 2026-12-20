const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { UPLOAD_DIR, MAX_FILE_SIZE } = require('../utils/fileValidator');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, _file, cb) => cb(null, `${Date.now()}-${require('crypto').randomUUID()}.pdf`)
});

function pdfFileFilter(_req, file, cb) {
  if (file.mimetype !== 'application/pdf' || path.extname(file.originalname).toLowerCase() !== '.pdf') {
    return cb(new Error('Only PDF files are allowed.'));
  }
  cb(null, true);
}

module.exports = multer({ storage, fileFilter: pdfFileFilter, limits: { fileSize: MAX_FILE_SIZE, files: 1 } });
