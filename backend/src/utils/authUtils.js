const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const SALT_ROUNDS = Number(process.env.BCRYPT_SALT_ROUNDS || 12);

async function hashPassword(plain) {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, roll: user.roll_number, admin: !!user.is_admin },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    { sub: user.id, jti: crypto.randomUUID() },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, process.env.JWT_ACCESS_SECRET);
}

function verifyRefreshToken(token) {
  return jwt.verify(token, process.env.JWT_REFRESH_SECRET);
}

/** We never store raw refresh tokens — only a SHA-256 hash, so a DB leak
 * doesn't hand out usable session tokens. */
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Short, URL-safe, human-shareable verification code printed on grade card PDFs. */
function generateVerificationCode() {
  return crypto.randomBytes(6).toString('hex').toUpperCase(); // e.g. "A1B2C3D4E5F6"
}

module.exports = {
  hashPassword,
  verifyPassword,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  hashToken,
  generateVerificationCode,
};
