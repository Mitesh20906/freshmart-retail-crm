const leadService = require('../services/lead.service');

async function submitEnquiry(req, res, next) {
  try {
    await leadService.captureLeadOrEnquiry({
      fullName: req.body.fullName,
      phone: req.body.phone,
      email: req.body.email,
      source: 'WEBSITE',
      message: req.body.message,
      actor: null,
    });

    // Always return a generic privacy-safe confirmation without leaking customer existence or IDs
    return res.status(201).json({
      success: true,
      message: 'Thank you! Your enquiry has been received. Our team will contact you soon.',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  submitEnquiry,
};
