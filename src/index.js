import { loadConfig } from './config.js';
import { createDb } from './db.js';
import { createService } from './service/index.js';
import { createBot } from './bot/index.js';
import { createReminders } from './reminders.js';
import { createWeb } from './web/index.js';

const config = loadConfig();
if (!config.databaseUrl) {
  throw new Error('DATABASE_URL is not set');
}

if (config.publicUrl.startsWith('https://') && config.sessionSecret === 'dev-secret') {
  throw new Error('SESSION_SECRET is not set');
}

const db = createDb(config.databaseUrl);
const service = createService(db);

createWeb({ service, config }).listen(config.port, () => {
  console.log(`website on ${config.publicUrl} (port ${config.port})`);
});

if (process.env.RENDER && config.publicUrl.startsWith('https://')) {
  setInterval(() => {
    fetch(`${config.publicUrl}/health`).catch(() => {});
  }, 10 * 60 * 1000);
}

if (config.botToken) {
  const bot = createBot({ token: config.botToken, service, config });
  await bot.init();
  config.botUsername = bot.botInfo.username;
  await bot.api.setMyCommands(bot.menuCommands);
  if (config.publicUrl.startsWith('https://')) {
    await bot.api.setChatMenuButton({
      menu_button: { type: 'web_app', text: 'Deadlines', web_app: { url: `${config.publicUrl}/app` } }
    });
  }
  createReminders({
    service,
    send: (telegramId, text) => bot.api.sendMessage(telegramId, text)
  }).start();
  bot.start({ onStart: (info) => console.log(`bot @${info.username} started`) });
} else {
  console.log('BOT_TOKEN is not set, the bot is off');
}
