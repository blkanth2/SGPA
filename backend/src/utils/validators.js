const { z } = require('zod');

// JNTU roll numbers are typically 10 chars, e.g. 21A91A0501 — kept flexible
// on purpose since format differs slightly by university/autonomous college.
const rollNumberSchema = z
  .string()
  .trim()
  .min(6, 'Roll number looks too short.')
  .max(20, 'Roll number looks too long.')
  .regex(/^[A-Za-z0-9]+$/, 'Roll number should contain only letters and numbers.');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password is too long.')
  .regex(/[A-Z]/, 'Password needs at least one uppercase letter.')
  .regex(/[a-z]/, 'Password needs at least one lowercase letter.')
  .regex(/[0-9]/, 'Password needs at least one number.');

const registerSchema = z.object({
  rollNumber: rollNumberSchema,
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phoneNumber: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/, 'Enter a valid mobile number.').optional().or(z.literal('')),
  password: passwordSchema,
  collegeName: z.string().trim().max(160).optional().or(z.literal('')),
  branch: z.string().trim().max(120).optional().or(z.literal('')),
  admissionYear: z.coerce.number().int().min(2000).max(2100).optional(),
  regulationCode: z.string().trim().max(20).optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(160), // roll number OR email
  password: z.string().min(1),
});

const forgotPasswordSchema = z.object({ email: z.string().trim().email().max(160) });
const resetPasswordSchema = z.object({ token: z.string().min(32).max(200), password: passwordSchema });
const requestOtpSchema = z.object({ phoneNumber: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/, 'Enter a valid mobile number.') });
const verifyOtpSchema = z.object({ phoneNumber: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/), code: z.string().regex(/^\d{6}$/, 'OTP must be 6 digits.') });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

const subjectSchema = z.object({
  subjectName: z.string().trim().min(1).max(160),
  subjectCode: z.string().trim().max(30).optional().or(z.literal('')),
  credits: z.coerce.number().nonnegative().max(20),
  gradeLetter: z.string().trim().min(1).max(5),
});

const sgpaCalculateSchema = z.object({
  regulationCode: z.string().trim().min(1),
  subjects: z.array(subjectSchema).min(1).max(20),
});

const saveSemesterSchema = z.object({
  regulationCode: z.string().trim().min(1),
  semesterNumber: z.coerce.number().int().min(1).max(12),
  academicYear: z.string().trim().max(20).optional().or(z.literal('')),
  subjects: z.array(subjectSchema).min(1).max(20),
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  collegeName: z.string().trim().max(160).optional().or(z.literal('')),
  branch: z.string().trim().max(120).optional().or(z.literal('')),
  admissionYear: z.coerce.number().int().min(2000).max(2100).optional(),
  cgpaMethod: z.enum(['credit_weighted', 'sgpa_average']).optional(),
});

/** Express middleware factory: validates req.body against a zod schema. */
function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    req.validated = result.data;
    next();
  };
}

module.exports = {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  requestOtpSchema,
  verifyOtpSchema,
  changePasswordSchema,
  sgpaCalculateSchema,
  saveSemesterSchema,
  profileUpdateSchema,
  validateBody,
};
