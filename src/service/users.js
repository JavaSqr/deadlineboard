export function usersService(db) {
  return {
    async registerUser({ telegramId, fullName, username }) {
      const name = String(fullName || '').trim().slice(0, 100) || 'Unknown';
      const { rows } = await db.query(
        `INSERT INTO app_user (telegram_id, full_name, username)
         VALUES ($1, $2, $3)
         ON CONFLICT (telegram_id) DO UPDATE SET full_name = EXCLUDED.full_name, username = EXCLUDED.username
         RETURNING *`,
        [telegramId, name, username || null]
      );
      return rows[0];
    },

    async userById(userId) {
      const { rows } = await db.query('SELECT * FROM app_user WHERE user_id = $1', [userId]);
      return rows[0] || null;
    },

    async userByTelegram(telegramId) {
      const { rows } = await db.query('SELECT * FROM app_user WHERE telegram_id = $1', [telegramId]);
      return rows[0] || null;
    }
  };
}
