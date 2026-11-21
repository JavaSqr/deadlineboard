import pg from 'pg';
import { createDb } from '../src/db.js';
import { createService } from '../src/service/index.js';
import { runSqlFile } from '../src/sql-files.js';

const adminUrl = process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:54333/postgres';
let counter = 0;

export async function createTestDatabase({ seed = false } = {}) {
  counter += 1;
  const name = `dbtest_${process.pid}_${Date.now()}_${counter}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const db = createDb(url.toString());
  const client = await db.pool.connect();
  try {
    await runSqlFile(client, 'schema');
    if (seed) {
      await runSqlFile(client, 'seed');
    }
  } finally {
    client.release();
  }
  const service = createService(db);

  async function drop() {
    await db.close();
    const cleaner = new pg.Client({ connectionString: adminUrl });
    await cleaner.connect();
    await cleaner.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await cleaner.end();
  }

  return { db, service, drop };
}

let telegramCounter = 1000;

export async function makeUser(service, name) {
  telegramCounter += 1;
  return service.registerUser({ telegramId: telegramCounter, fullName: name, username: name.toLowerCase() });
}

export function inDays(days, hour = 12) {
  const date = new Date(Date.now() + days * 86400000);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
}

import { createBot } from '../src/bot/index.js';

const botInfo = {
  id: 1, is_bot: true, first_name: 'Test', username: 'deadline_test_bot', can_join_groups: true,
  can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false,
  has_main_web_app: false
};

export function createBotHarness(service, config = {}) {
  const bot = createBot({
    token: '123456:fake-token',
    service,
    botInfo,
    config: { publicUrl: 'https://example.test', sessionSecret: 'test-secret', ...config }
  });
  let calls = [];
  bot.api.config.use(async (previous, method, payload) => {
    calls.push({ method, payload });
    return { ok: true, result: true };
  });
  let updateId = 0;

  function person(telegramId, name) {
    return { id: telegramId, is_bot: false, first_name: name, username: name.toLowerCase() };
  }

  async function run(update) {
    calls = [];
    updateId += 1;
    await bot.handleUpdate({ update_id: updateId, ...update });
    return calls.filter((call) => call.method === 'sendMessage').map((call) => call.payload);
  }

  return {
    bot,
    allCalls: () => calls,
    say(telegramId, name, text) {
      const message = {
        message_id: updateId + 1, date: Math.floor(Date.now() / 1000),
        chat: { id: telegramId, type: 'private' }, from: person(telegramId, name), text
      };
      if (text.startsWith('/')) {
        const length = text.split(/\s/)[0].length;
        message.entities = [{ type: 'bot_command', offset: 0, length }];
      }
      return run({ message });
    },
    press(telegramId, name, data) {
      return run({
        callback_query: {
          id: String(updateId + 1), from: person(telegramId, name), chat_instance: 'test', data,
          message: { message_id: 1, date: 0, chat: { id: telegramId, type: 'private' } }
        }
      });
    }
  };
}
