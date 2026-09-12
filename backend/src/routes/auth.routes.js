const express = require('express');
const rateLimit = require('express-rate-limit');
const { register, login, forgotPassword, resetPassword, requestOtp, verifyOtp, refresh, logout } = require('../controllers/auth.controller');
const { registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema, requestOtpSchema, verifyOtpSchema, validateBody } = require('../utils/validators');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MIN || 15) * 60 * 1000,
  max: Number(process.env.LOGIN_RATE_LIMIT_MAX || 8),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes before trying again.' },
});

router.post('/register', loginLimiter, validateBody(registerSchema), register);
router.post('/login', loginLimiter, validateBody(loginSchema), login);
router.post('/forgot-password', loginLimiter, validateBody(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', validateBody(resetPasswordSchema), resetPassword);
router.post('/otp/request', loginLimiter, validateBody(requestOtpSchema), requestOtp);
router.post('/otp/verify', loginLimiter, validateBody(verifyOtpSchema), verifyOtp);
router.post('/refresh', refresh);
router.post('/logout', logout);

module.exports = router;
