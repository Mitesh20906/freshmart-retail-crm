const AppError = require('../utils/AppError');

function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    const payload = {
      success: false,
      message: err.message,
    };
    if (err.errors) {
      payload.errors = err.errors;
    }
    if (err.code) {
      payload.code = err.code;
    }
    return res.status(err.statusCode).json(payload);
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON request body.',
    });
  }

  if (err && err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      message: 'A record with the provided unique field already exists.',
    });
  }

  if (err && err.code === 'P2025') {
    return res.status(404).json({
      success: false,
      message: 'Requested record was not found.',
    });
  }

  return res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
}

module.exports = {
  errorHandler,
};
