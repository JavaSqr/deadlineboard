import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase, createBotHarness } from './helpers.js';
import { createReminders, isQuiet } from '../src/reminders.js';

let env;
let sent;
let reminders;

before(async () => {
  env = await createTestDatabase({ seed: true });
  sent = [];
  reminders = createReminders({
    service: env.service,
    send: async (telegramId, text) => {
      sent.push({ telegramId, text });
    }
  });
});

after(() => env.drop());

async function deadlineOf(title) {
  const { rows } = await env.db.query('SELECT deadline FROM assignment WHERE title = $1', [title]);
  return rows[0].deadline;
}

test('the tick sends what is due and never sends the same reminder twice', async () => {
  const now = new Date();
  assert.equal(await reminders.tick(now), 2);
  assert.deepEqual(sent.map((item) => item.telegramId).sort(), [100003, 100005]);
  assert.match(sent[0].text, /Project proposal/);
  assert.equal(await reminders.tick(now), 0);
  assert.equal(await reminders.tick(new Date(now.getTime() + 60000)), 0);
});

test('two rules due together give one message', async () => {
  sent.length = 0;
  const deadline = await deadlineOf('Project proposal');
  const later = new Date(deadline.getTime() - 100 * 60000);
  await reminders.tick(later);
  const forDina = sent.filter((item) => item.telegramId === 100003);
  assert.equal(forDina.length, 1);
  const { rows } = await env.db.query('SELECT COUNT(*) AS n FROM reminder_log WHERE rule_id IN (1, 2)');
  assert.equal(rows[0].n, 2);
});

test('a moved deadline is reminded again', async () => {
  sent.length = 0;
  await env.db.withUser(3, (client) => client.query(
    "UPDATE assignment SET deadline = deadline + interval '1 day' WHERE title = 'Project proposal'"
  ));
  const moved = await deadlineOf('Project proposal');
  await reminders.tick(new Date(moved.getTime() - 100 * 60000));
  assert.ok(sent.some((item) => item.telegramId === 100003));
});

test('quiet hours hold the message back until they end', async () => {
  sent.length = 0;
  const deadline = await deadlineOf('Stack and queue lab');
  const { rows } = await env.db.query("SELECT user_id FROM app_user WHERE telegram_id = 100004");
  await env.service.removeRule(4, 3);
  await env.service.addRule(rows[0].user_id, 120);
  const now = new Date(deadline.getTime() - 90 * 60000);
  await env.service.setQuietHours(4, '00:00', '23:59');
  assert.equal(isQuiet({ quiet_from: '00:00:00', quiet_to: '23:59:00' }, now), true);
  await reminders.tick(now);
  assert.equal(sent.filter((item) => item.telegramId === 100004).length, 0);
  await env.service.setQuietHours(4, null, null);
  await reminders.tick(now);
  assert.equal(sent.filter((item) => item.telegramId === 100004).length, 1);
});

test('quiet hours use the time zone of the user', () => {
  const now = new Date('2026-12-10T20:30:00Z');
  const item = { quiet_from: '23:00:00', quiet_to: '07:00:00' };
  assert.equal(isQuiet({ ...item, time_zone: 'Asia/Tashkent' }, now), true);
  assert.equal(isQuiet({ ...item, time_zone: 'Europe/London' }, now), false);
});

test('quiet hours across midnight', () => {
  const at = (hour, minute) => new Date(Date.UTC(2026, 11, 1, hour - 5, minute));
  const item = { quiet_from: '23:00:00', quiet_to: '07:00:00' };
  assert.equal(isQuiet(item, at(23, 30)), true);
  assert.equal(isQuiet(item, at(3, 0)), true);
  assert.equal(isQuiet(item, at(7, 0)), false);
  assert.equal(isQuiet(item, at(12, 0)), false);
});

test('a failed send does not repeat the reminder', async () => {
  const failing = createReminders({
    service: env.service,
    send: async () => {
      throw new Error('blocked');
    }
  });
  const deadline = await deadlineOf('Induction worksheet');
  await env.service.addRule(5, 30);
  const original = console.error;
  console.error = () => {};
  try {
    await failing.tick(new Date(deadline.getTime() - 10 * 60000));
    await failing.tick(new Date(deadline.getTime() - 9 * 60000));
  } finally {
    console.error = original;
  }
  const { rows } = await env.db.query('SELECT COUNT(*) AS n FROM reminder_log WHERE assignment_id = 8 AND rule_id IN (SELECT rule_id FROM reminder_rule WHERE user_id = 5)');
  assert.equal(rows[0].n, 1);
});

test('the bot commands manage reminders and quiet hours', async () => {
  const chat = createBotHarness(env.service);
  const texts = (replies) => replies.map((reply) => reply.text).join('\n');
  assert.match(texts(await chat.say(100003, 'Dina', '/remind 2h')), /2 h before the deadline of every assignment/);
  assert.match(texts(await chat.say(100003, 'Dina', '/remind 2h')), /already/);
  assert.match(texts(await chat.say(100003, 'Dina', '/remind soon')), /Use: \/remind/);
  assert.match(texts(await chat.say(100003, 'Dina', '/remind 1d 99')), /not found/);
  assert.match(texts(await chat.say(100003, 'Dina', '/quiet 22:00 08:00')), /22:00-08:00/);
  const list = texts(await chat.say(100003, 'Dina', '/reminders'));
  assert.match(list, /1 d before every assignment/);
  assert.match(list, /Quiet hours: 22:00-08:00/);
  assert.match(texts(await chat.say(100003, 'Dina', '/unremind 1')), /deleted/);
  assert.match(texts(await chat.say(100002, 'Bilal', '/unremind 2')), /not found/);
  assert.match(texts(await chat.say(100003, 'Dina', '/quiet off')), /off/);
});
