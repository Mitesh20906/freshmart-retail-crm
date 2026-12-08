const { z } = require('zod');

const notificationIdParamSchema = z.object({
  id: z.coerce
    .number({ error: 'Notification ID must be a number.' })
    .int('Notification ID must be an integer.')
    .positive('Notification ID must be a positive integer.'),
});

const leadNotificationParamSchema = z.object({
  leadId: z.coerce
    .number({ error: 'Lead ID must be a number.' })
    .int('Lead ID must be an integer.')
    .positive('Lead ID must be a positive integer.'),
});

const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

module.exports = {
  notificationIdParamSchema,
  leadNotificationParamSchema,
  listNotificationsQuerySchema,
};
