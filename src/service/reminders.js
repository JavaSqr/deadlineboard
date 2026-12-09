import { AppError, guarded } from '../errors.js';

const DUE_SQL = `
  SELECT r.rule_id, r.user_id, u.telegram_id, u.quiet_from, u.quiet_to, u.time_zone, r.minutes_before,
         a.assignment_id, a.title, a.deadline, g.name AS group_name, p.name AS parent_name
  FROM reminder_rule r
  JOIN app_user u ON u.user_id = r.user_id
  JOIN assignment a ON r.assignment_id IS NULL OR a.assignment_id = r.assignment_id
  JOIN student_group g ON g.group_id = a.group_id
  LEFT JOIN student_group p ON p.group_id = g.parent_group_id
  CROSS JOIN LATERAL group_access(a.group_id, r.user_id) acc
  WHERE acc.is_member AND a.deleted_at IS NULL AND a.deadline > $1
    AND a.deadline - r.minutes_before * interval '1 minute' <= $1
    AND NOT EXISTS (SELECT 1 FROM reminder_log l
                    WHERE l.rule_id = r.rule_id AND l.assignment_id = a.assignment_id AND l.for_deadline = a.deadline)
  ORDER BY r.user_id, a.deadline, r.minutes_before`;

export function remindersService(db) {
  return {
    async addRule(userId, minutes, assignmentId = null) {
      return guarded(async () => {
        if (assignmentId !== null) {
          const { rows } = await db.query(
            `SELECT a.assignment_id FROM assignment a
             CROSS JOIN LATERAL group_access(a.group_id, $1) acc
             WHERE a.assignment_id = $2 AND a.deleted_at IS NULL AND acc.is_member`,
            [userId, assignmentId]
          );
          if (!rows[0]) {
            throw new AppError('Assignment not found.');
          }
        }
        const { rows } = await db.query(
          'INSERT INTO reminder_rule (user_id, assignment_id, minutes_before) VALUES ($1, $2, $3) RETURNING *',
          [userId, assignmentId, minutes]
        );
        return rows[0];
      });
    },

    async listRules(userId) {
      const { rows } = await db.query(
        `SELECT r.rule_id, r.minutes_before, r.assignment_id, a.title
         FROM reminder_rule r LEFT JOIN assignment a ON a.assignment_id = r.assignment_id
         WHERE r.user_id = $1
         ORDER BY r.rule_id`,
        [userId]
      );
      return rows;
    },

    async removeRule(userId, ruleId) {
      const result = await db.query('DELETE FROM reminder_rule WHERE rule_id = $1 AND user_id = $2', [ruleId, userId]);
      if (result.rowCount === 0) {
        throw new AppError('Reminder not found.');
      }
    },

    async setQuietHours(userId, from, to) {
      await db.query('UPDATE app_user SET quiet_from = $2, quiet_to = $3 WHERE user_id = $1', [userId, from, to]);
    },

    async dueReminders(now) {
      const { rows } = await db.query(DUE_SQL, [now]);
      return rows;
    },

    async claimReminders(ruleIds, assignmentId, deadline) {
      const result = await db.query(
        `INSERT INTO reminder_log (rule_id, assignment_id, for_deadline)
         SELECT rule_id, $2, $3 FROM unnest($1::int[]) AS rule_id
         ON CONFLICT DO NOTHING`,
        [ruleIds, assignmentId, deadline]
      );
      return result.rowCount > 0;
    }
  };
}
