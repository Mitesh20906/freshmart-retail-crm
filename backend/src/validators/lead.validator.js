const { z } = require('zod');

const leadSourceEnum = z.enum(['WEBSITE', 'PHONE', 'WHATSAPP', 'STORE_VISIT']);
const pipelineStageEnum = z.enum([
  'NEW',
  'CONTACTED',
  'INTERESTED',
  'NEGOTIATION',
  'WON',
  'LOST',
]);

const optionalContactString = z
  .union([z.string().trim().max(120), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null || val === '') return null;
    return val;
  });

const publicEnquirySchema = z
  .object({
    fullName: z
      .string({ error: 'Full name is required.' })
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(120, 'Full name must not exceed 120 characters.'),
    phone: optionalContactString,
    email: optionalContactString,
    message: z
      .string({ error: 'Enquiry message is required.' })
      .trim()
      .min(3, 'Message must be at least 3 characters.')
      .max(2000, 'Message must not exceed 2000 characters.'),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: 'At least one contact identifier (phone or email) is required.',
    path: ['phone'],
  });

const createLeadSchema = z
  .object({
    fullName: z
      .string({ error: 'Full name is required.' })
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(120, 'Full name must not exceed 120 characters.'),
    phone: optionalContactString,
    email: optionalContactString,
    source: leadSourceEnum,
    message: z
      .string({ error: 'Enquiry message is required.' })
      .trim()
      .min(3, 'Message must be at least 3 characters.')
      .max(2000, 'Message must not exceed 2000 characters.'),
    assignedToId: z.number().int().positive().nullable().optional(),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: 'At least one contact identifier (phone or email) is required.',
    path: ['phone'],
  });

const leadIdParamSchema = z.object({
  id: z.coerce
    .number({ error: 'Lead ID must be a number.' })
    .int('Lead ID must be an integer.')
    .positive('Lead ID must be a positive integer.'),
});

const listLeadsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  stage: pipelineStageEnum.optional(),
  source: leadSourceEnum.optional(),
  assignedToId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(120).optional(),
});

const updateLeadSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(120, 'Full name must not exceed 120 characters.')
      .optional(),
    phone: z
      .union([z.string().trim().max(120), z.null()])
      .optional()
      .transform((val) => (val === '' ? null : val)),
    email: z
      .union([z.string().trim().max(120), z.null()])
      .optional()
      .transform((val) => (val === '' ? null : val)),
  })
  .refine(
    (data) =>
      data.fullName !== undefined || data.phone !== undefined || data.email !== undefined,
    {
      message: 'At least one permitted field (fullName, phone, or email) must be provided.',
    }
  );

const assignLeadSchema = z.object({
  assignedToId: z
    .number({ error: 'assignedToId must be a valid integer or null.' })
    .int('assignedToId must be an integer.')
    .positive('assignedToId must be a positive integer.')
    .nullable(),
});

const updateLeadStageSchema = z.object({
  stage: pipelineStageEnum,
  note: z
    .union([z.string().trim().max(500, 'Note must not exceed 500 characters.'), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null || val === '') return null;
      return val;
    }),
});

const addLeadEnquirySchema = z.object({
  source: leadSourceEnum.default('PHONE'),
  message: z
    .string({ error: 'Enquiry message is required.' })
    .trim()
    .min(3, 'Message must be at least 3 characters.')
    .max(2000, 'Message must not exceed 2000 characters.'),
});

module.exports = {
  leadSourceEnum,
  pipelineStageEnum,
  publicEnquirySchema,
  createLeadSchema,
  leadIdParamSchema,
  listLeadsQuerySchema,
  updateLeadSchema,
  assignLeadSchema,
  updateLeadStageSchema,
  addLeadEnquirySchema,
};
