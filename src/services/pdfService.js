const fs = require('fs/promises');
const path = require('path');
const { PDFDocument } = require('pdf-lib');
const { hasPdfSignature, UPLOAD_DIR, DOWNLOAD_DIR } = require('../utils/fileValidator');

async function validateAndStoreUpload(file) {
  if (!file) throw Object.assign(new Error('Choose a PDF file.'), { status: 400 });
  if (!(await hasPdfSignature(file.path))) {
    await fs.unlink(file.path).catch(() => {});
    throw Object.assign(new Error('The uploaded file is not a valid PDF.'), { status: 400 });
  }
  const bytes = await fs.readFile(file.path);
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return { id: path.basename(file.filename, '.pdf'), originalName: file.originalname, pages: pdf.getPageCount(), size: file.size };
}

async function saveExport(id, bytes) {
  await fs.mkdir(DOWNLOAD_DIR, { recursive: true });
  const filename = `${id}.pdf`;
  const fullPath = path.join(DOWNLOAD_DIR, filename);
  await fs.writeFile(fullPath, bytes);
  return { filename, fullPath };
}

function getUploadPath(id) {
  if (!/^[a-zA-Z0-9-]+$/.test(id)) throw Object.assign(new Error('Invalid file id.'), { status: 400 });
  return path.join(UPLOAD_DIR, `${id}.pdf`);
}

module.exports = { validateAndStoreUpload, saveExport, getUploadPath };
