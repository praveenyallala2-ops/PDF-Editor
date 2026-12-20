const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');
const { validateAndStoreUpload, saveExport, getUploadPath } = require('../services/pdfService');
const { safePdfName, hasPdfSignature } = require('../utils/fileValidator');

async function uploadPdf(req, res, next) {
  try {
    const result = await validateAndStoreUpload(req.file);
    res.status(201).json({ message: 'PDF uploaded successfully.', file: result, downloadUrl: `/api/pdf/${result.id}/download` });
  } catch (error) { next(error); }
}

async function exportPdf(req, res, next) {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'Attach the edited PDF in the "pdf" field.' });
    if (!(await hasPdfSignature(file.path))) {
      fs.unlink(file.path, () => {});
      return res.status(400).json({ error: 'Export is not a valid PDF.' });
    }
    const requestedName = safePdfName(req.body.filename || 'edited-document.pdf');
    const id = `${Date.now()}-${require('crypto').randomUUID()}`;
    const target = path.join(path.dirname(file.path), `${id}.pdf`);
    fs.renameSync(file.path, target);
    res.download(target, requestedName, (err) => { if (err && !res.headersSent) next(err); });
  } catch (error) { next(error); }
}

async function downloadOriginal(req, res, next) {
  try {
    const fullPath = getUploadPath(req.params.id);
    if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'PDF not found. It may have expired or been removed.' });
    res.download(fullPath, 'original-document.pdf');
  } catch (error) { next(error); }
}

async function pdfInfo(req, res, next) {
  try {
    const fullPath = getUploadPath(req.params.id);
    if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'PDF not found.' });
    const pdf = await PDFDocument.load(fs.readFileSync(fullPath));
    res.json({ pages: pdf.getPageCount(), title: pdf.getTitle() || 'Untitled PDF' });
  } catch (error) { next(error); }
}

module.exports = { uploadPdf, exportPdf, downloadOriginal, pdfInfo };
