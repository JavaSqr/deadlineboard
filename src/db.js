import pg from 'pg';

pg.types.setTypeParser(20, (value) => Number(value));

export function sslFor(env = process.env) {
  return env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : undefined;
}

export function createDb(connectionString, ssl = sslFor()) {
  const pool = new pg.Pool({ connectionString, ssl, idleTimeoutMillis: 300000, keepAlive: true });
  pool.on('error', (error) => console.error(`database: ${error.message}`));

  async function withUser(userId, work) {
    const id = Number(userId);
    if (!Number.isInteger(id)) {
      throw new Error('Bad user id');
    }
    const client = await pool.connect();
    try {
      await client.query(`BEGIN; SELECT set_config('app.user_id', '${id}', true)`);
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
