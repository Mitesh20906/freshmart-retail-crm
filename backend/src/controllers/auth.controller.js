const authService = require('../services/auth.service');

async function login(req, res, next) {
  try {
    const result = await authService.loginUser(req.body);
    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

function me(req, res) {
  return res.status(200).json({
    success: true,
    message: 'Authenticated user profile retrieved.',
    data: {
      user: req.user,
    },
  });
}

module.exports = {
  login,
  me,
};
