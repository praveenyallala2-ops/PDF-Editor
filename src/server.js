const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const pdfRoutes = require('./routes/pdfRoutes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { ROOT, UPLOAD_DIR, DOWNLOAD_DIR } = require('./utils/fileValidator');

const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/pdf', pdfRoutes);
app.use(express.static(path.join(ROOT, 'public')));
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use(notFound);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 3000;
if (require.main === module) app.listen(PORT, () => console.log(`PDF Studio running at http://localhost:${PORT}`));
module.exports = app;
