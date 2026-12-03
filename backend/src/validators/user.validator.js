const { z } = require('zod');

const userRoleEnum = z.enum(['ADMIN', 'SALES_STAFF']);

const userIdParamSchema = z.object({
  id: z.coerce
    .number({ error: 'User ID must be a number.' })
    .int('User ID must be an integer.')
    .positive('User ID must be a positive integer.'),
});

const listUsersQuerySchema = z.object({
  role: userRoleEnum.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

const createUserSchema = z.object({
  name: z
    .string({ error: 'Name is required.' })
    .trim()
    .min(2, 'Name must be at least 2 characters.')
    .max(100, 'Name must not exceed 100 characters.'),
  email: z
    .string({ error: 'Email is required.' })
    .trim()
    .toLowerCase()
    .pipe(z.email('Please provide a valid email address.')),
  password: z
    .string({ error: 'Password is required.' })
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must not exceed 128 characters.'),
  role: userRoleEnum.default('SALES_STAFF'),
});

const updateUserSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(100, 'Name must not exceed 100 characters.')
      .optional(),
    role: userRoleEnum.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined || data.role !== undefined || data.isActive !== undefined,
    {
      message: 'At least one field (name, role, or isActive) must be provided.',
    }
  );

module.exports = {
  userIdParamSchema,
  listUsersQuerySchema,
  createUserSchema,
  updateUserSchema,
};
