const { verifyAccessToken } = require('../utils/authUtils');
const { pool } = require('../config/db');

/**
 * Requires a valid access token (Bearer header). Attaches req.user with
 * fresh DB data (not just JWT claims) so we always respect is_active /
 * role changes immediately.
 */
async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (e) {
      return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    }

    const result = await pool.query(
      'SELECT id, roll_number, full_name, email, is_admin, is_active FROM users WHERE id = $1',
      [payload.sub]
    );
    const user = result.rows[0];
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Account not found or disabled.' });
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || !req.user.is_admin) {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

module.exports = { requireAuth, requireAdmin };
