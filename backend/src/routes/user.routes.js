const express = require('express');
const userController = require('../controllers/user.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/role.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
  userIdParamSchema,
  listUsersQuerySchema,
  createUserSchema,
  updateUserSchema,
} = require('../validators/user.validator');

const router = express.Router();

// All user management routes require ADMIN authentication
router.use(authenticate, requireRole('ADMIN'));

router.get('/', validate(listUsersQuerySchema, 'query'), userController.list);
router.post('/', validate(createUserSchema), userController.create);
router.patch(
  '/:id',
  validate(userIdParamSchema, 'params'),
  validate(updateUserSchema),
  userController.update
);
router.delete(
  '/:id',
  validate(userIdParamSchema, 'params'),
  userController.remove
);

module.exports = router;
