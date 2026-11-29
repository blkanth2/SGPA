const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');
const { pool } = require('../config/db');
const { UPLOAD_DIR } = require('../middleware/upload');
const { verifyPassword, hashPassword } = require('../utils/authUtils');

async function getProfile(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT u.id, u.roll_number, u.full_name, u.email, u.college_name, u.branch, u.admission_year,
              u.photo_url, u.cgpa_method, u.created_at, r.code AS regulation_code, r.display_name AS regulation_name
       FROM users u LEFT JOIN regulations r ON r.id = u.regulation_id
       WHERE u.id = $1`,
      [req.user.id]
    );
    const u = result.rows[0];
    res.json({
      id: u.id,
      rollNumber: u.roll_number,
      fullName: u.full_name,
      email: u.email,
      collegeName: u.college_name,
      branch: u.branch,
      admissionYear: u.admission_year,
      photoUrl: u.photo_url,
      cgpaMethod: u.cgpa_method,
      regulationCode: u.regulation_code,
      regulationName: u.regulation_name,
      memberSince: u.created_at,
    });
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const { rollNumber, fullName, collegeName, branch, admissionYear, cgpaMethod } = req.validated;

    const fields = [];
    const values = [];
    let idx = 1;
    const set = (col, val) => {
      fields.push(`${col} = $${idx++}`);
      values.push(val);
    };
    if (rollNumber !== undefined) set('roll_number', rollNumber.toUpperCase());
    if (fullName !== undefined) set('full_name', fullName);
    if (collegeName !== undefined) set('college_name', collegeName || null);
    if (branch !== undefined) set('branch', branch || null);
    if (admissionYear !== undefined) set('admission_year', admissionYear);
    if (cgpaMethod !== undefined) set('cgpa_method', cgpaMethod);

    if (!fields.length) return res.status(400).json({ error: 'No fields to update.' });

    fields.push(`updated_at = now()`);
    values.push(req.user.id);

    await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = $${idx}`, values);
    res.json({ ok: true });
  } catch (err) {
    if (err.code === '23505' && err.constraint === 'users_roll_number_key') {
      return res.status(409).json({ error: 'That roll number is already in use.' });
    }
    next(err);
  }
}

/** Photo is re-encoded server-side with sharp — strips EXIF/metadata and normalizes format/size. */
async function uploadPhoto(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });

    const filename = `${req.user.id}-${crypto.randomBytes(6).toString('hex')}.webp`;
    const outPath = path.join(UPLOAD_DIR, filename);

    await sharp(req.file.buffer)
      .rotate() // auto-orient, then strip EXIF by re-encoding
      .resize(512, 512, { fit: 'cover' })
      .webp({ quality: 85 })
      .toFile(outPath);

    // Remove old photo file if present
    const oldRes = await pool.query('SELECT photo_url FROM users WHERE id = $1', [req.user.id]);
    const oldUrl = oldRes.rows[0]?.photo_url;
    if (oldUrl) {
      const oldPath = path.join(UPLOAD_DIR, path.basename(oldUrl));
      fs.unlink(oldPath, () => {});
    }

    const publicUrl = `/uploads/photos/${filename}`;
    await pool.query('UPDATE users SET photo_url = $1, updated_at = now() WHERE id = $2', [publicUrl, req.user.id]);

    res.json({ photoUrl: publicUrl });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.validated;
    const result = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const ok = await verifyPassword(currentPassword, result.rows[0].password_hash);
    if (!ok) return res.status(401).json({ error: 'Current password is incorrect.' });

    const newHash = await hashPassword(newPassword);
    await pool.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [newHash, req.user.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { getProfile, updateProfile, uploadPhoto, changePassword };
