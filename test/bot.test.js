import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase, createBotHarness } from './helpers.js';

let env;
let chat;
const ALI = [1, 'Ali'];
const DINA = [2, 'Dina'];

const texts = (replies) => replies.map((reply) => reply.text).join('\n---\n');

before(async () => {
  env = await createTestDatabase();
  chat = createBotHarness(env.service);
});

after(() => env.drop());

test('/start registers the user and shows help', async () => {
  const out = texts(await chat.say(...ALI, '/start'));
  assert.match(out, /Hello, Ali/);
  assert.match(out, /\/newgroup/);
  assert.equal((await env.service.userByTelegram(1)).full_name, 'Ali');
});

test('a group and a subgroup are created and shown', async () => {
  const created = texts(await chat.say(...ALI, '/newgroup CAU 3rd course'));
  assert.match(created, /Group #1 "CAU 3rd course" created/);
  const code = created.match(/Invite code: <code>(\w{8})<\/code>/)[1];
  const sub = texts(await chat.say(...ALI, '/newsubgroup 1 Databases'));
  assert.match(sub, /Subgroup #2 "Databases" created/);
  const groups = texts(await chat.say(...ALI, '/groups'));
  assert.match(groups, /<b>CAU 3rd course<\/b> {2}#1\nowner · invite <code>\w{8}<\/code>/);
  assert.match(groups, /<b>CAU 3rd course \/ Databases<\/b> {2}#2/);

  const joined = texts(await chat.say(...DINA, `/join ${code}`));
  assert.match(joined, /You joined/);
  const dinaGroups = texts(await chat.say(...DINA, '/groups'));
  assert.match(dinaGroups, /Databases/);
  assert.doesNotMatch(dinaGroups, /code/);
});

test('the one-line /add works and /list shows it', async () => {
  const out = texts(await chat.say(...ALI, '/add 2 | Lab 1 | 2099-12-10 18:00 | read chapter 3'));
  assert.match(out, /Added\./);
  assert.match(out, /Deadline: 2099-12-10 18:00/);
  assert.match(out, /Status: confirmed by Ali/);
  const list = texts(await chat.say(...DINA, '/list'));
  assert.match(list, /Upcoming<\/b> \(1\)\n\n🟤 <b>Lab 1<\/b> {2}#1\n<i>CAU 3rd course \/ Databases<\/i>/);
});

test('the step-by-step /add keeps a student assignment unconfirmed', async () => {
  const choose = await chat.say(...DINA, '/add');
  assert.equal(choose[0].reply_markup.inline_keyboard.length, 2);
  await chat.press(...DINA, 'addg:2');
  const askDate = texts(await chat.say(...DINA, 'Quiz <1>'));
  assert.match(askDate, /deadline/);
  assert.match(texts(await chat.say(...DINA, 'tomorrow')), /not valid/);
  const askText = texts(await chat.say(...DINA, '10.12.2099 09:30'));
  assert.match(askText, /description/);
  const done = texts(await chat.say(...DINA, '-'));
  assert.match(done, /<b>Quiz &lt;1&gt;<\/b>/);
  assert.match(done, /2099-12-10 09:30/);
  assert.match(done, /A teacher still has to confirm it/);
});

test('/cancel stops the questions and errors are friendly', async () => {
  await chat.say(...DINA, '/add');
  await chat.press(...DINA, 'addg:2');
  assert.match(texts(await chat.say(...DINA, '/cancel')), /Cancelled/);
  assert.equal(texts(await chat.say(...DINA, 'just text')), '');
  assert.match(texts(await chat.say(...DINA, '/join NOPE1234')), /No group has this code/);
  assert.match(texts(await chat.say(...DINA, '/show 999')), /not found/);
});

test('/timezone shows, sets and resets the time zone, dates follow it', async () => {
  assert.match(texts(await chat.say(...ALI, '/timezone')), /Asia\/Tashkent, UTC\+5/);
  assert.match(texts(await chat.say(...ALI, '/timezone moscow')), /Europe\/Moscow, UTC\+3/);
  assert.match(texts(await chat.say(...ALI, '/timezone Mars')), /Unknown time zone/);
  const added = texts(await chat.say(...ALI, '/add 2 | Moscow quiz | 2099-05-01 12:00'));
  assert.match(added, /Deadline: 2099-05-01 12:00/);
  const item = (await env.service.listAssignments((await env.service.userByTelegram(1)).user_id)).find((row) => row.title === 'Moscow quiz');
  assert.equal(item.deadline.toISOString(), '2099-05-01T09:00:00.000Z');
  assert.match(texts(await chat.say(...ALI, '/timezone auto')), /follows your device/);
  assert.equal((await env.service.userByTelegram(1)).zone_auto, true);
  await chat.say(...ALI, '/timezone Asia/Tashkent');
});

test('/show prints one assignment', async () => {
  const out = texts(await chat.say(...DINA, '/show 1'));
  assert.match(out, /Description:\n<blockquote>read chapter 3<\/blockquote>/);
});
