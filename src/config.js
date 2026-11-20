export function loadConfig(env = process.env) {
  return {
    databaseUrl: env.DATABASE_URL,
    botToken: env.BOT_TOKEN || '',
    publicUrl: (env.PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    port: Number(env.PORT || 3000),
    sessionSecret: env.SESSION_SECRET || 'dev-secret',
    devLogin: env.DEV_LOGIN === '1'
  };
}
