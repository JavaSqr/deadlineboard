export function usersService(db) {
  async function userByTelegram(telegramId) {
    const { rows } = await db.query('SELECT * FROM app_user WHERE telegram_id = $1', [telegramId]);
    return rows[0] || null;
  }

  return {
    userByTelegram,

    async registerUser({ telegramId, fullName, username }) {
      const name = String(fullName || '').trim().slice(0, 100) || 'Unknown';
      const login = username || null;
      const found = await userByTelegram(telegramId);
      if (found) {
        if (found.full_name === name && found.username === login) {
          return found;
        }
        const { rows } = await db.query(
          'UPDATE app_user SET full_name = $2, username = $3 WHERE user_id = $1 RETURNING *',
          [found.user_id, name, login]
        );
        return rows[0];
      }
      const { rows } = await db.query(
        `INSERT INTO app_user (telegram_id, full_name, username)
         VALUES ($1, $2, $3)
         ON CONFLICT (telegram_id) DO UPDATE SET full_name = EXCLUDED.full_name, username = EXCLUDED.username
         RETURNING *`,
        [telegramId, name, login]
      );
      return rows[0];
    },

    async userById(userId) {
      const { rows } = await db.query('SELECT * FROM app_user WHERE user_id = $1', [userId]);
      return rows[0] || null;
    },

    async setTimeZone(userId, zone, auto) {
      const { rows } = await db.query(
        'UPDATE app_user SET time_zone = $2, zone_auto = $3 WHERE user_id = $1 RETURNING *',
        [userId, zone, auto]
      );
      return rows[0] || null;
    },

    async syncTimeZone(userId, zone) {
      await db.query('UPDATE app_user SET time_zone = $2 WHERE user_id = $1 AND zone_auto', [userId, zone]);
    }
  };
}
