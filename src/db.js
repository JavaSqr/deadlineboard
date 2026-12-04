import pg from 'pg';

pg.types.setTypeParser(20, (value) => Number(value));

export function sslFor(env = process.env) {
  return env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : undefined;
}

export function createDb(connectionString, ssl = sslFor()) {
  const pool = new pg.Pool({ connectionString, ssl });

  async function withUser(userId, work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.user_id', $1, true)", [String(userId)]);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    pool,
    query: (text, params) => pool.query(text, params),
    withUser,
    close: () => pool.end()
  };
}
