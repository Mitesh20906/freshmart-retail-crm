const leadService = require('../services/lead.service');

async function create(req, res, next) {
  try {
    const result = await leadService.captureLeadOrEnquiry({
      fullName: req.body.fullName,
      phone: req.body.phone,
      email: req.body.email,
      source: req.body.source,
      message: req.body.message,
      assignedToId: req.body.assignedToId,
      actor: req.user,
    });

    if (result.isDuplicate) {
      if (!result.canViewLeadDetails) {
        return res.status(200).json({
          success: true,
          isDuplicate: true,
          message:
            'Existing lead found (assigned to another staff member or awaiting Admin assignment). Enquiry has been logged.',
          data: {
            isDuplicate: true,
            enquiryLogged: true,
            leadAccessible: false,
          },
        });
      }

      return res.status(200).json({
        success: true,
        isDuplicate: true,
        message: 'Duplicate lead detected. Enquiry added to existing lead.',
        data: {
          isDuplicate: true,
          lead: result.lead,
          enquiry: result.enquiry,
        },
      });
    }

    return res.status(201).json({
      success: true,
      isDuplicate: false,
      message: 'Lead created successfully.',
      data: {
        isDuplicate: false,
        lead: result.lead,
        enquiry: result.enquiry,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function list(req, res, next) {
  try {
    const filters = (req.validated && req.validated.query) || {};
    const result = await leadService.listLeads(filters, req.user);
    return res.status(200).json({
      success: true,
      message: 'Leads retrieved.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getById(req, res, next) {
  try {
    const { id } = req.validated.params;
    const lead = await leadService.getLeadById(id, req.user);
    return res.status(200).json({
      success: true,
      message: 'Lead retrieved.',
      data: { lead },
    });
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const { id } = req.validated.params;
    const lead = await leadService.updateLead(id, req.body, req.user);
    return res.status(200).json({
      success: true,
      message: 'Lead updated successfully.',
      data: { lead },
    });
  } catch (err) {
    return next(err);
  }
}

async function assign(req, res, next) {
  try {
    const { id } = req.validated.params;
    const lead = await leadService.assignLead(id, req.body.assignedToId, req.user);
    return res.status(200).json({
      success: true,
      message: 'Lead assignment updated successfully.',
      data: { lead },
    });
  } catch (err) {
    return next(err);
  }
}

async function updateStage(req, res, next) {
  try {
    const { id } = req.validated.params;
    const result = await leadService.updateLeadStage(id, req.body, req.user);
    return res.status(200).json({
      success: true,
      message: 'Lead pipeline stage updated successfully.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getHistory(req, res, next) {
  try {
    const { id } = req.validated.params;
    const result = await leadService.getLeadHistory(id, req.user);
    return res.status(200).json({
      success: true,
      message: 'Lead pipeline history retrieved.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function addEnquiry(req, res, next) {
  try {
    const { id } = req.validated.params;
    const result = await leadService.addLeadEnquiry(id, req.body, req.user);
    return res.status(201).json({
      success: true,
      message: 'Customer enquiry recorded successfully.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { id } = req.validated.params;
    const result = await leadService.removeLead(id, req.user);
    return res.status(200).json({
      success: true,
      message: 'Customer removed from active dashboard safely. Historical records preserved.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  create,
  list,
  getById,
  update,
  assign,
  updateStage,
  getHistory,
  addEnquiry,
  remove,
};
