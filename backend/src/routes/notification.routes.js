const express = require('express');
const notificationController = require('../controllers/notification.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/role.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
  notificationIdParamSchema,
  leadNotificationParamSchema,
  listNotificationsQuerySchema,
} = require('../validators/notification.validator');

const router = express.Router();

router.use(authenticate, requireRole('ADMIN', 'SALES_STAFF'));

router.get('/', validate(listNotificationsQuerySchema, 'query'), notificationController.list);
router.get('/unread-count', notificationController.unreadCount);
router.patch('/read-all', notificationController.markAllRead);
router.patch(
  '/lead/:leadId/read',
  validate(leadNotificationParamSchema, 'params'),
  notificationController.markLeadRead
);
router.patch(
  '/:id/read',
  validate(notificationIdParamSchema, 'params'),
  notificationController.markRead
);

module.exports = router;
