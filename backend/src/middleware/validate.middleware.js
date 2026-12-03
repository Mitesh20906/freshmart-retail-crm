const AppError = require('../utils/AppError');

function validate(schema, target = 'body') {
  return (req, res, next) => {
    const input = req[target];
    const result = schema.safeParse(input);

    if (!result.success) {
      const formattedErrors = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || target,
        message: issue.message,
      }));
      return next(new AppError('Validation failed.', 400, formattedErrors));
    }

    req.validated = {
      ...(req.validated || {}),
      [target]: result.data,
    };

    if (target === 'body') {
      req.body = result.data;
    }

    return next();
  };
}

module.exports = {
  validate,
};
