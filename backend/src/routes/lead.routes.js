const express = require('express');
const leadController = require('../controllers/lead.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/role.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
  createLeadSchema,
  leadIdParamSchema,
  listLeadsQuerySchema,
  updateLeadSchema,
  assignLeadSchema,
  updateLeadStageSchema,
  addLeadEnquirySchema,
} = require('../validators/lead.validator');

const router = express.Router();

router.use(authenticate, requireRole('ADMIN', 'SALES_STAFF'));

router.post('/', validate(createLeadSchema), leadController.create);
router.get('/', validate(listLeadsQuerySchema, 'query'), leadController.list);
router.get('/:id', validate(leadIdParamSchema, 'params'), leadController.getById);
router.patch(
  '/:id',
  validate(leadIdParamSchema, 'params'),
  validate(updateLeadSchema),
  leadController.update
);
router.post(
  '/:id/enquiries',
  validate(leadIdParamSchema, 'params'),
  validate(addLeadEnquirySchema),
  leadController.addEnquiry
);
router.patch(
  '/:id/assign',
  requireRole('ADMIN'),
  validate(leadIdParamSchema, 'params'),
  validate(assignLeadSchema),
  leadController.assign
);
router.patch(
  '/:id/stage',
  validate(leadIdParamSchema, 'params'),
  validate(updateLeadStageSchema),
  leadController.updateStage
);
router.get('/:id/history', validate(leadIdParamSchema, 'params'), leadController.getHistory);
router.delete(
  '/:id',
  requireRole('ADMIN'),
  validate(leadIdParamSchema, 'params'),
  leadController.remove
);

module.exports = router;
