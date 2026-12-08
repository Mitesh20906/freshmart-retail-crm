const userService = require('../services/user.service');

async function list(req, res, next) {
  try {
    const queryFilters = (req.validated && req.validated.query) || {};
    const users = await userService.listUsers(queryFilters);
    return res.status(200).json({
      success: true,
      message: 'Staff users retrieved.',
      data: { users },
    });
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const user = await userService.createUser(req.body);
    return res.status(201).json({
      success: true,
      message: 'Staff user created successfully.',
      data: { user },
    });
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const { id } = req.validated.params;
    const user = await userService.updateUser(id, req.body, req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Staff user updated successfully.',
      data: { user },
    });
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { id } = req.validated.params;
    const result = await userService.removeUser(id, req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Staff account removed safely. Historical records preserved.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  list,
  create,
  update,
  remove,
};
