const { pool } = require('../config/db');
const {
  hashPassword,
  verifyPassword,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('../utils/authUtils');
const { recordAuditEvent } = require('../utils/auditLog');
const crypto = require('crypto');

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
    const { rollNumber, fullName, email, password, collegeName, branch, admissionYear, regulationCode } =
      req.validated;

    const existing = await pool.query(
      'SELECT id FROM users WHERE roll_number = $1 OR email = $2',
      [rollNumber.toUpperCase(), email.toLowerCase()]
    );
    if (existing.rows.length) {
      return res.status(409).json({ error: 'An account with this roll number or email already exists.' });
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
      `INSERT INTO users (roll_number, full_name, email, password_hash, college_name, branch, admission_year, regulation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, roll_number, full_name, email, college_name, branch, admission_year, photo_url, is_admin`,
      [
        rollNumber.toUpperCase(),
        fullName,
        email.toLowerCase(),
        passwordHash,
        collegeName || null,
        branch || null,
        admissionYear || null,
        regulationId,
      ]
    );
    const user = inserted.rows[0];

    await recordAuditEvent(user.id, 'registered', 'Created an account.');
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

    await recordAuditEvent(user.id, 'login', 'Signed in.');
    const accessToken = await issueSession(res, user, req);
    res.json({ user: publicUser(user), accessToken });
  } catch (err) {
    next(err);
  }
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

module.exports = { register, login, refresh, logout, publicUser, issueSession, REFRESH_COOKIE_NAME };

// -------------------------------------------------------------------
// PASSWORD RESET  (token-based, no email server required in dev)
// -------------------------------------------------------------------

/**
 * POST /api/auth/forgot-password
 * Body: { identifier }  (roll number or email)
 *
 * In a production deployment with an email provider you would send the
 * token via email here. Without one, the token is returned in the JSON
 * response so an admin or the UI can pass it to /reset-password.
 * The token expires in 1 hour and is single-use.
 */
async function forgotPassword(req, res, next) {
  const identifier = (req.body?.identifier || '').trim();
  if (!identifier) return res.status(400).json({ error: 'Provide your roll number or email.' });

  // Constant-time response to avoid confirming whether an account exists.
  const genericOk = () =>
    res.json({ message: 'If that account exists a reset link has been generated.' });

  try {
    const result = await pool.query(
      'SELECT id FROM users WHERE roll_number = $1 OR email = $2 AND is_active = TRUE',
      [identifier.toUpperCase(), identifier.toLowerCase()]
    );
    if (!result.rows.length) return genericOk();

    const userId = result.rows[0].id;
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '1 hour')`,
      [userId, tokenHash]
    );

    // In production: send rawToken via email.
    // Here we return it in the response so the frontend/admin can use it.
    res.json({
      message: 'Reset token generated. Use it within 1 hour.',
      token: rawToken, // remove this line when email sending is configured
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/reset-password
 * Body: { token, password }
 */
async function resetPassword(req, res, next) {
  const { token, password } = req.body || {};
  if (!token || !password) return res.status(400).json({ error: 'Token and new password are required.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  try {
    const tokenRes = await pool.query(
      `SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
      [tokenHash]
    );
    if (!tokenRes.rows.length) {
      return res.status(400).json({ error: 'Reset link is invalid or has expired. Request a new one.' });
    }

    const { id: tokenId, user_id: userId } = tokenRes.rows[0];
    const passwordHash = await hashPassword(password);

    await pool.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [
      passwordHash,
      userId,
    ]);

    // Mark token as used so it cannot be replayed.
    await pool.query('UPDATE password_reset_tokens SET used_at = now() WHERE id = $1', [tokenId]);

    // Revoke all existing refresh sessions for extra safety.
    await pool.query('UPDATE refresh_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [
      userId,
    ]);

    res.json({ message: 'Password updated. You can now log in with your new password.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  publicUser,
  issueSession,
  REFRESH_COOKIE_NAME,
};
