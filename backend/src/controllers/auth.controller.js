const { pool } = require('../config/db');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const {
  hashPassword,
  verifyPassword,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('../utils/authUtils');

const REFRESH_COOKIE_NAME = 'jntu_refresh';
const REFRESH_COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  // Same-origin (monorepo/reverse-proxy) deploys should use 'lax' (default).
  // Cross-domain deploys (e.g. frontend on Vercel, API on Render) need 'none'
  // — set COOKIE_SAMESITE=none in that case (requires secure=true, i.e. HTTPS).
  sameSite: process.env.COOKIE_SAMESITE || 'lax',
  path: '/api/auth',
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
};

const MAX_FAILED_ATTEMPTS = 6;
const LOCK_MINUTES = 15;

async function register(req, res, next) {
  try {
    const { rollNumber, fullName, email, phoneNumber, password, collegeName, branch, admissionYear, regulationCode } =
      req.validated;

    const existing = await pool.query(
      'SELECT id FROM users WHERE roll_number = $1 OR email = $2 OR ($3 IS NOT NULL AND phone_number = $3)',
      [rollNumber.toUpperCase(), email.toLowerCase(), phoneNumber || null]
    );
    if (existing.rows.length) {
      return res.status(409).json({ error: 'An account with this roll number, email, or mobile number already exists.' });
    }

    let regulationId = null;
    if (regulationCode) {
      const reg = await pool.query('SELECT id FROM regulations WHERE code = $1 AND is_active = TRUE', [
        regulationCode,
      ]);
      if (!reg.rows.length) {
        return res.status(400).json({ error: `Unknown regulation "${regulationCode}".` });
      }
      regulationId = reg.rows[0].id;
    }

    const passwordHash = await hashPassword(password);

    const inserted = await pool.query(
      `INSERT INTO users (roll_number, full_name, email, phone_number, password_hash, college_name, branch, admission_year, regulation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, roll_number, full_name, email, college_name, branch, admission_year, photo_url, is_admin`,
      [
        rollNumber.toUpperCase(),
        fullName,
        email.toLowerCase(),
        phoneNumber || null,
        passwordHash,
        collegeName || null,
        branch || null,
        admissionYear || null,
        regulationId,
      ]
    );
    const user = inserted.rows[0];

    const accessToken = await issueSession(res, user, req);
    res.status(201).json({ user: publicUser(user), accessToken });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { identifier, password } = req.validated;
    const idNorm = identifier.trim();

    const result = await pool.query(
      `SELECT * FROM users WHERE roll_number = $1 OR email = $2`,
      [idNorm.toUpperCase(), idNorm.toLowerCase()]
    );
    const user = result.rows[0];

    // Constant-shape response to avoid leaking which accounts exist.
    const genericError = () => res.status(401).json({ error: 'Invalid credentials.' });

    if (!user) return genericError();

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const minutesLeft = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return res.status(423).json({ error: `Account temporarily locked. Try again in ${minutesLeft} minute(s).` });
    }

    if (!user.is_active) return genericError();

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      const failedCount = user.failed_login_count + 1;
      const lockUntil = failedCount >= MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000)
        : null;
      await pool.query('UPDATE users SET failed_login_count = $1, locked_until = $2 WHERE id = $3', [
        failedCount,
        lockUntil,
        user.id,
      ]);
      return genericError();
    }

    await pool.query('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1', [user.id]);

    const accessToken = await issueSession(res, user, req);
    res.json({ user: publicUser(user), accessToken });
  } catch (err) {
    next(err);
  }
}

function hashValue(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function randomOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function frontendOrigin() {
  return (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0].trim();
}

async function sendEmail(to, subject, text) {
  if (!process.env.SMTP_HOST) {
    console.log(`[email fallback] To: ${to}\nSubject: ${subject}\n${text}`);
    return;
  }
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text });
}

async function sendSms(phoneNumber, message) {
  if (!process.env.TWILIO_ACCOUNT_SID) {
    console.log(`[sms fallback] To: ${phoneNumber}\n${message}`);
    return;
  }
  const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const body = new URLSearchParams({ To: phoneNumber, From: process.env.TWILIO_FROM_NUMBER, Body: message });
  await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
}

async function forgotPassword(req, res, next) {
  try {
    const { email } = req.validated;
    const userRes = await pool.query('SELECT id FROM users WHERE email = $1 AND is_active = TRUE', [email.toLowerCase()]);
    if (userRes.rows.length) {
      const token = crypto.randomBytes(32).toString('hex');
      await pool.query('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userRes.rows[0].id]);
      await pool.query("INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,now() + interval '30 minutes')", [userRes.rows[0].id, hashValue(token)]);
      await sendEmail(email, 'Reset your JNTU Calculator password', `Open this link within 30 minutes to reset your password:\n\n${frontendOrigin()}/reset-password?token=${token}`);
    }
    res.json({ message: 'If that email is registered, a password reset link has been sent.' });
  } catch (err) { next(err); }
}

async function resetPassword(req, res, next) {
  try {
    const { token, password } = req.validated;
    const result = await pool.query('SELECT * FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()', [hashValue(token)]);
    if (!result.rows.length) return res.status(400).json({ error: 'This reset link is invalid or expired.' });
    const passwordHash = await hashPassword(password);
    await pool.query('UPDATE users SET password_hash = $1, failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = $2', [passwordHash, result.rows[0].user_id]);
    await pool.query('UPDATE password_reset_tokens SET used_at = now() WHERE id = $1', [result.rows[0].id]);
    res.json({ message: 'Password reset successful. You can log in now.' });
  } catch (err) { next(err); }
}

async function requestOtp(req, res, next) {
  try {
    const { phoneNumber } = req.validated;
    const userRes = await pool.query('SELECT id FROM users WHERE phone_number = $1 AND is_active = TRUE', [phoneNumber]);
    if (userRes.rows.length) {
      const code = randomOtp();
      await pool.query('UPDATE login_otps SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userRes.rows[0].id]);
      await pool.query("INSERT INTO login_otps (user_id, code_hash, expires_at) VALUES ($1,$2,now() + interval '5 minutes')", [userRes.rows[0].id, hashValue(code)]);
      await sendSms(phoneNumber, `Your JNTU Calculator login OTP is ${code}. It expires in 5 minutes.`);
    }
    res.json({ message: 'If that mobile number is registered, an OTP has been sent.' });
  } catch (err) { next(err); }
}

async function verifyOtp(req, res, next) {
  try {
    const { phoneNumber, code } = req.validated;
    const userRes = await pool.query('SELECT * FROM users WHERE phone_number = $1 AND is_active = TRUE', [phoneNumber]);
    if (!userRes.rows.length) return res.status(401).json({ error: 'Invalid or expired OTP.' });
    const otpRes = await pool.query('SELECT * FROM login_otps WHERE user_id = $1 AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1', [userRes.rows[0].id]);
    if (!otpRes.rows.length || otpRes.rows[0].attempts >= 5 || otpRes.rows[0].code_hash !== hashValue(code)) {
      if (otpRes.rows.length) await pool.query('UPDATE login_otps SET attempts = attempts + 1 WHERE id = $1', [otpRes.rows[0].id]);
      return res.status(401).json({ error: 'Invalid or expired OTP.' });
    }
    await pool.query('UPDATE login_otps SET used_at = now() WHERE id = $1', [otpRes.rows[0].id]);
    const accessToken = await issueSession(res, userRes.rows[0], req);
    res.json({ user: publicUser(userRes.rows[0]), accessToken });
  } catch (err) { next(err); }
}

async function refresh(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'No active session.' });

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    const tokenHash = hashToken(token);
    const sessionRes = await pool.query(
      `SELECT * FROM refresh_sessions WHERE user_id = $1 AND token_hash = $2 AND revoked_at IS NULL AND expires_at > now()`,
      [payload.sub, tokenHash]
    );
    if (!sessionRes.rows.length) {
      return res.status(401).json({ error: 'Session no longer valid. Please log in again.' });
    }

    const userRes = await pool.query('SELECT * FROM users WHERE id = $1 AND is_active = TRUE', [payload.sub]);
    const user = userRes.rows[0];
    if (!user) return res.status(401).json({ error: 'Account not found.' });

    // Rotate refresh token (revoke old, issue new) to limit replay window.
    await pool.query('UPDATE refresh_sessions SET revoked_at = now() WHERE id = $1', [sessionRes.rows[0].id]);
    const accessToken = await issueSession(res, user, req);

    res.json({ accessToken, user: publicUser(user) });
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (token) {
      const tokenHash = hashToken(token);
      await pool.query('UPDATE refresh_sessions SET revoked_at = now() WHERE token_hash = $1', [tokenHash]);
    }
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

/** Issues access + refresh tokens: sets refresh cookie, stores its hash, returns access token in body. */
async function issueSession(res, user, req) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const tokenHash = hashToken(refreshToken);

  await pool.query(
    `INSERT INTO refresh_sessions (user_id, token_hash, user_agent, ip_address, expires_at)
     VALUES ($1,$2,$3,$4, now() + interval '30 days')`,
    [user.id, tokenHash, req?.headers?.['user-agent'] || null, req?.ip || null]
  );

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTS);
  return accessToken;
}

function publicUser(u) {
  return {
    id: u.id,
    rollNumber: u.roll_number,
    fullName: u.full_name,
    email: u.email,
    collegeName: u.college_name,
    branch: u.branch,
    admissionYear: u.admission_year,
    photoUrl: u.photo_url,
    cgpaMethod: u.cgpa_method,
    isAdmin: u.is_admin,
  };
}

module.exports = { register, login, forgotPassword, resetPassword, requestOtp, verifyOtp, refresh, logout, publicUser, issueSession, REFRESH_COOKIE_NAME };
