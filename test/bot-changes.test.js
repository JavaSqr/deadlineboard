import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase, createBotHarness } from './helpers.js';

let env;
let chat;
const ALI = [1, 'Ali'];
const BILAL = [2, 'Bilal'];
const DINA = [3, 'Dina'];
const texts = (replies) => replies.map((reply) => reply.text).join('\n---\n');

before(async () => {
  env = await createTestDatabase();
  chat = createBotHarness(env.service);
  const created = texts(await chat.say(...ALI, '/newgroup Course'));
  const code = created.match(/Invite code: <code>(\w{8})<\/code>/)[1];
  await chat.say(...ALI, '/newsubgroup 1 Maths');
  await chat.say(...BILAL, `/join ${code}`);
  await chat.say(...DINA, `/join ${code}`);
});

after(() => env.drop());

test('owner promotes a teacher and gives owner status', async () => {
  const members = texts(await chat.say(...ALI, '/members 1'));
  assert.match(members, /1\. Ali - owner/);
  assert.match(texts(await chat.say(...BILAL, '/role 1 2 teacher')), /Only the owner/);
  assert.match(texts(await chat.say(...ALI, '/role 1 2 teacher')), /Bilal is now a teacher/);
  assert.match(texts(await chat.say(...ALI, '/owner 1 2 on')), /Bilal has owner status/);
  assert.match(texts(await chat.say(...ALI, '/owner 1 3 on')), /Only a teacher/);
  assert.match(texts(await chat.say(...ALI, '/members 1')), /Bilal - teacher with owner status/);
});

test('a student adds, a teacher confirms with the button', async () => {
  await chat.say(...DINA, '/add 2 | Essay | 2099-05-01 10:00');
  const shown = await chat.say(...DINA, '/show 1');
  const buttons = shown[0].reply_markup.inline_keyboard.flat().map((button) => button.text);
  assert.deepEqual(buttons, ['🕓 History', '🗑 Delete']);
  assert.match(texts(await chat.say(...DINA, '/confirm 1')), /Only a teacher/);
  const teacherView = await chat.say(...BILAL, '/show 1');
  const teacherButtons = teacherView[0].reply_markup.inline_keyboard.flat().map((button) => button.text);
  assert.deepEqual(teacherButtons, ['✅ Confirm', '🕓 History', '🗑 Delete']);
  assert.match(texts(await chat.press(...BILAL, 'conf:1')), /Confirmed\./);
});

test('edit works for the author and the history lists everything', async () => {
  assert.match(texts(await chat.say(...DINA, '/edit 1 deadline 2099-05-02 11:30')), /Changed\./);
  assert.match(texts(await chat.say(...DINA, '/edit 1 title Essay about SQL')), /Essay about SQL/);
  assert.match(texts(await chat.say(...DINA, '/edit 1 deadline soon')), /not valid/);
  assert.match(texts(await chat.say(...DINA, '/edit 1 colour red')), /Use: \/edit/);
  const history = texts(await chat.say(...ALI, '/history 1'));
  assert.match(history, /Dina \(@dina\) added "Essay"/);
  assert.match(history, /Bilal \(@bilal\) confirmed the assignment/);
  assert.match(history, /moved the deadline from 2099-05-01 10:00 to 2099-05-02 11:30/);
  assert.match(history, /renamed "Essay" to "Essay about SQL"/);
});

test('delete asks first and then hides the assignment', async () => {
  const ask = await chat.say(...DINA, '/delete 1');
  assert.match(ask[0].text, /Delete "Essay about SQL"\?/);
  assert.match(texts(await chat.press(...DINA, 'delyes:1')), /Deleted/);
  assert.match(texts(await chat.say(...DINA, '/list')), /No assignments yet/);
  assert.match(texts(await chat.say(...DINA, '/show 1')), /not found/);
});

test('a student cannot delete the group, the owner can after a confirmation', async () => {
  assert.match(texts(await chat.say(...BILAL, '/deletegroup 1')), /Delete "Course"/);
  assert.match(texts(await chat.press(...BILAL, 'dgyes:1')), /Only the owner/);
  assert.match(texts(await chat.press(...ALI, 'dgyes:1')), /Group "Course" deleted/);
  assert.match(texts(await chat.say(...ALI, '/groups')), /no groups/);
});
