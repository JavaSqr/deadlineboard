import { loadConfig } from './config.js';
import { createDb } from './db.js';
import { createService } from './service/index.js';
import { createBot } from './bot/index.js';

const config = loadConfig();
if (!config.databaseUrl) {
  throw new Error('DATABASE_URL is not set');
}

const db = createDb(config.databaseUrl);
const service = createService(db);

if (config.botToken) {
  const bot = createBot({ token: config.botToken, service, config });
  await bot.api.setMyCommands(bot.menuCommands);
  bot.start({ onStart: (info) => console.log(`bot @${info.username} started`) });
} else {
  console.log('BOT_TOKEN is not set, the bot is off');
}
