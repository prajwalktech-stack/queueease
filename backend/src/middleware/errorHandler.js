const env = require('../config/env');

function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || (err.code === '22P02' ? 400 : 500);

  if (statusCode >= 500) {
    console.error('[Server Error]', err);
  }

  const message =
    statusCode >= 500 && env.isProduction
      ? 'An unexpected server error occurred. Please try again.'
      : err.message || 'Request failed.';

  res.status(statusCode).json({ error: message });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
