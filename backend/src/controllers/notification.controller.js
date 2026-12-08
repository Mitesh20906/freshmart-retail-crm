const notificationService = require('../services/notification.service');

async function list(req, res, next) {
  try {
    const query = (req.validated && req.validated.query) || {};
    const result = await notificationService.listNotifications(query, req.user);
    return res.status(200).json({
      success: true,
      message: 'Notifications retrieved.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function unreadCount(req, res, next) {
  try {
    const result = await notificationService.getUnreadCount(req.user);
    return res.status(200).json({
      success: true,
      message: 'Unread notification count retrieved.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function markRead(req, res, next) {
  try {
    const { id } = req.validated.params;
    const result = await notificationService.markAsRead(id, req.user);
    return res.status(200).json({
      success: true,
      message: 'Notification marked as read.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    const result = await notificationService.markAllAsRead(req.user);
    return res.status(200).json({
      success: true,
      message: 'All notifications marked as read.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function markLeadRead(req, res, next) {
  try {
    const { leadId } = req.validated.params;
    const result = await notificationService.markLeadEnquiriesAsRead(leadId, req.user);
    return res.status(200).json({
      success: true,
      message: 'Lead enquiry notifications marked as read.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  list,
  unreadCount,
  markRead,
  markAllRead,
  markLeadRead,
};
