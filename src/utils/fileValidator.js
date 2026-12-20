const fs = require('fs/promises');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DOWNLOAD_DIR = path.join(ROOT, 'downloads');
const MAX_FILE_SIZE = 25 * 1024 * 1024;

async function hasPdfSignature(filePath) {
  const handle = await fs.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(5);
    const { bytesRead } = await handle.read(buffer, 0, 5, 0);
    return bytesRead === 5 && buffer.toString('ascii') === '%PDF-';
  } finally {
    await handle.close();
  }
}

function safePdfName(name = 'edited-document.pdf') {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return base.toLowerCase().endsWith('.pdf') ? base : `${base || 'document'}.pdf`;
}

module.exports = { ROOT, UPLOAD_DIR, DOWNLOAD_DIR, MAX_FILE_SIZE, hasPdfSignature, safePdfName };
