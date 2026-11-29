const { pool } = require('../config/db');

async function recordAuditEvent(userId, eventType, summary, database = pool) {
  const result = await database.query(
    `INSERT INTO admin_audit_events
       (actor_user_id, actor_name, actor_email, actor_roll_number, event_type, summary)
     SELECT id, full_name, email, roll_number, $2, $3
     FROM users
     WHERE id = $1
     RETURNING id`,
    [userId, eventType, summary.slice(0, 500)]
  );
  if (!result.rows.length) {
    throw new Error(`Could not record "${eventType}" audit event for the account.`);
  }
}

module.exports = { recordAuditEvent };
