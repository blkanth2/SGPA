require('dotenv').config();
const { pool } = require('../config/db');

async function grantAdmin() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: npm run admin:grant -- user@example.com');
    process.exitCode = 1;
    await pool.end();
    return;
  }

  try {
    const result = await pool.query(
      `UPDATE users
       SET is_admin = TRUE, updated_at = now()
       WHERE lower(email) = $1
       RETURNING full_name, email`,
      [email]
    );
    if (!result.rows.length) {
      console.error(`No account found for ${email}. Register that account first.`);
      process.exitCode = 1;
      return;
    }
    console.log(`Admin access granted to ${result.rows[0].full_name} (${result.rows[0].email}).`);
  } catch (err) {
    console.error('Could not grant admin access:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

grantAdmin();
