const express = require('express');
const upload = require('../config/multer');
const controller = require('../controllers/pdfController');
const router = express.Router();
router.post('/upload', upload.single('pdf'), controller.uploadPdf);
router.post('/export', upload.single('pdf'), controller.exportPdf);
router.get('/:id/info', controller.pdfInfo);
router.get('/:id/download', controller.downloadOriginal);
module.exports = router;
