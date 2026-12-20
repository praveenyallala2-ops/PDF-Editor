function notFound(_req, res) { res.status(404).json({ error: 'Route not found.' }); }
function errorHandler(err, _req, res, _next) {
  console.error(err);
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400);
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'PDF must be 25 MB or smaller.' : (err.message || 'Unexpected server error.');
  if (res.headersSent) return;
  res.status(status).json({ error: message });
}
module.exports = { notFound, errorHandler };
