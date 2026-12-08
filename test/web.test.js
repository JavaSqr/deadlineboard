import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createTestDatabase, createBotHarness } from './helpers.js';
import { createWeb } from '../src/web/index.js';
import { checkInitData, readToken, signToken } from '../src/auth.js';

const BOT_TOKEN = '123456:fake-token';
const config = {
  botToken: BOT_TOKEN, publicUrl: 'http://localhost', sessionSecret: 'test-secret', devLogin: false
};

let env;
let server;
let origin;
let dina;
let bilal;
let chat;

function cookieJar() {
  const jar = {};
  return {
    async fetch(path, options = {}) {
      const headers = { ...(options.headers || {}) };
      const cookie = Object.entries(jar).map(([name, value]) => `${name}=${value}`).join('; ');
      if (cookie) {
        headers.cookie = cookie;
      }
      const response = await fetch(origin + path, { redirect: 'manual', ...options, headers });
      for (const line of response.headers.getSetCookie()) {
        const [pair] = line.split(';');
        const [name, value] = pair.split('=');
        if (/Max-Age=0/.test(line)) {
          delete jar[name];
        } else {
          jar[name] = value;
        }
      }
      return response;
    },
    post(path, fields) {
      return this.fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString()
      });
    }
  };
}

function initDataFor(telegramId, ageSeconds = 0, token = BOT_TOKEN) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000) - ageSeconds),
    user: JSON.stringify({ id: telegramId, first_name: 'X' }),
    query_id: 'abc'
  });
  const text = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  params.set('hash', createHmac('sha256', key).update(text).digest('hex'));
  return params.toString();
}

async function login(jar, userId) {
  const response = await jar.fetch(`/login?t=${signToken({ uid: userId }, config.sessionSecret, 600)}`);
  assert.equal(response.status, 302);
}

before(async () => {
  env = await createTestDatabase();
  chat = createBotHarness(env.service, { publicUrl: config.publicUrl, sessionSecret: config.sessionSecret });
  const created = (await chat.say(1, 'Ali', '/newgroup Course'))[0].text;
  const code = created.match(/Invite code: <code>(\w{8})<\/code>/)[1];
  await chat.say(1, 'Ali', '/newsubgroup 1 Maths');
  await chat.say(2, 'Bilal', `/join ${code}`);
  await chat.say(3, 'Dina', `/join ${code}`);
  await chat.say(1, 'Ali', '/role 1 2 teacher');
  dina = await env.service.userByTelegram(3);
  bilal = await env.service.userByTelegram(2);
  server = createWeb({ service: env.service, config }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await env.drop();
});

test('the landing page is public, the board asks to sign in through the bot', async () => {
  const landing = await cookieJar().fetch('/');
  assert.equal(landing.status, 200);
  assert.match(await landing.text(), /on one board/);
  const response = await cookieJar().fetch('/board');
  assert.equal(response.status, 401);
  assert.match(await response.text(), /send <code>\/login<\/code>/i);
});

test('health check answers without a session', async () => {
  const response = await cookieJar().fetch('/health');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'ok');
});

test('a bad or expired token is refused, a good one signs in', async () => {
  const jar = cookieJar();
  assert.equal((await jar.fetch('/login?t=abc')).status, 401);
  const old = signToken({ uid: dina.user_id }, config.sessionSecret, -5);
  assert.equal((await jar.fetch(`/login?t=${old}`)).status, 401);
  const response = await jar.fetch(`/login?t=${signToken({ uid: dina.user_id }, config.sessionSecret, 600)}`);
  assert.equal(response.headers.get('location'), '/board');
  const page = await jar.fetch('/board');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Dina/);
  assert.match(await (await jar.fetch('/')).text(), /Open your board/);
});

test('the bot /login link works on the site', async () => {
  const reply = (await chat.say(3, 'Dina', '/login'))[0].text;
  const link = reply.match(/http:\/\/localhost(\S+)/)[1];
  const jar = cookieJar();
  assert.equal((await jar.fetch(link)).status, 302);
  assert.equal((await jar.fetch('/board')).status, 200);
});

test('a student adds an assignment on the website, a teacher confirms and edits it', async () => {
  const student = cookieJar();
  await login(student, dina.user_id);
  const added = await student.post('/board/a', {
    group: '2', title: 'Web essay <b>', deadline: '2099-03-04T10:15', description: 'two pages', back: '#/'
  });
  assert.equal(added.status, 302);
  assert.match(added.headers.get('location'), /^\/board\?msg=Added.*#\/a\/1$/);
  const page = await (await student.fetch('/board')).text();
  assert.match(page, /Web essay &lt;b&gt;/);
  assert.match(page, /2099-03-04 10:15/);
  assert.match(page, /not confirmed yet/);
  assert.doesNotMatch(page, />Confirm</);

  const teacher = cookieJar();
  await login(teacher, bilal.user_id);
  assert.match(await (await teacher.fetch('/board')).text(), />Confirm</);
  await teacher.post('/board/a/1/confirm', { back: '#/a/1' });
  assert.match(await (await teacher.fetch('/board')).text(), /confirmed by Bilal/);

  const denied = await teacher.post('/board/a/1/edit', { title: 'Hacked', deadline: '2099-03-04T10:15', description: '', back: '#/a/1' });
  assert.match(denied.headers.get('location'), /err=.*#\/a\/1$/);
  await student.post('/board/a/1/edit', { title: 'Web essay', deadline: '2099-03-05T10:15', description: 'two pages', back: '#/a/1' });
  const history = await (await student.fetch('/board')).text();
  assert.match(history, /moved the deadline from 2099-03-04 10:15 to 2099-03-05 10:15/);
  assert.match(history, /renamed &#34;Web essay &lt;b&gt;&#34; to &#34;Web essay&#34;/);
});

test('saving a form without changes writes no history', async () => {
  const student = cookieJar();
  await login(student, dina.user_id);
  const before = (await env.service.assignmentHistory(dina.user_id, 1)).length;
  await student.post('/board/a/1/edit', { title: 'Web essay', deadline: '2099-03-05T10:15', description: 'two pages', back: '#/a/1' });
  assert.equal((await env.service.assignmentHistory(dina.user_id, 1)).length, before);
});

test('a form sent by the page script gets the new board back without a redirect', async () => {
  const student = cookieJar();
  await login(student, dina.user_id);
  const response = await student.fetch('/board/a/1/edit', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-board': '1' },
    body: new URLSearchParams({ title: 'Web essay', deadline: 'nope', description: '', back: '#/a/1' }).toString()
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-hash'), '#/a/1');
  const html = await response.text();
  assert.match(html, /id="board"/);
  assert.match(html, /The date is not valid/);
});

test('a wrong date, a missing assignment and an old link are handled', async () => {
  const student = cookieJar();
  await login(student, dina.user_id);
  const wrong = await student.post('/board/a', { group: '2', title: 'X', deadline: 'nope', back: '#/' });
  assert.match(decodeURIComponent(wrong.headers.get('location')), /err=The date is not valid/);
  const missing = await student.post('/board/a/999/confirm', { back: '#/a/999' });
  assert.match(decodeURIComponent(missing.headers.get('location')), /err=Assignment not found/);
  const old = await student.fetch('/a/1');
  assert.equal(old.headers.get('location'), '/board#/a/1');
  assert.equal((await student.fetch('/nothing-here')).status, 404);
});

test('groups: create, join by code, subgroup, roles and owner status', async () => {
  const owner = cookieJar();
  await login(owner, (await env.service.userByTelegram(1)).user_id);
  await owner.post('/board/groups', { name: 'Second', back: '#/groups' });
  assert.match(await (await owner.fetch('/board')).text(), /Second/);
  await owner.post('/board/groups/1/owner', { user: String(bilal.user_id), enabled: 'on', back: '#/g/1' });
  assert.match(await (await owner.fetch('/board')).text(), /teacher with owner status/);
  const student = cookieJar();
  await login(student, dina.user_id);
  const denied = await student.post('/board/groups/1/role', { user: String(bilal.user_id), role: 'student', back: '#/g/1' });
  assert.match(decodeURIComponent(denied.headers.get('location')), /Only the owner/);
  assert.doesNotMatch(await (await student.fetch('/board')).text(), /Delete group/);
  assert.match(await (await owner.fetch('/board')).text(), /Delete group/);
});

test('the time zone follows the device until the user picks one', async () => {
  const student = cookieJar();
  await login(student, dina.user_id);
  await student.post('/board/zone/sync', { zone: 'Europe/London', back: '#/' });
  let page = await (await student.fetch('/board')).text();
  assert.match(page, /data-zone="Europe\/London"/);
  assert.match(page, /moved the deadline from 2099-03-04 05:15 to 2099-03-05 05:15/);

  await student.post('/board/zone', { zone: 'Asia/Tokyo', back: '#/settings' });
  await student.post('/board/zone/sync', { zone: 'Europe/Paris', back: '#/' });
  page = await (await student.fetch('/board')).text();
  assert.match(page, /Asia\/Tokyo, UTC\+9/);
  assert.match(page, /set by you/);

  await student.post('/board/a', { group: '2', title: 'Tokyo test', deadline: '2099-06-01T09:00', back: '#/' });
  const added = (await env.service.listAssignments(dina.user_id)).find((item) => item.title === 'Tokyo test');
  assert.equal(added.deadline.toISOString(), '2099-06-01T00:00:00.000Z');

  const wrong = await student.post('/board/zone', { zone: 'Mars/Base', back: '#/settings' });
  assert.match(decodeURIComponent(wrong.headers.get('location')), /err=Unknown time zone/);

  await student.post('/board/zone', { zone: 'auto', device: 'Asia/Tashkent', back: '#/settings' });
  const user = await env.service.userById(dina.user_id);
  assert.equal(user.time_zone, 'Asia/Tashkent');
  assert.equal(user.zone_auto, true);
});

test('initData is checked: right token, wrong token, old data', () => {
  assert.equal(checkInitData(initDataFor(3), BOT_TOKEN).id, 3);
  assert.equal(checkInitData(initDataFor(3, 0, '999:other'), BOT_TOKEN), null);
  assert.equal(checkInitData(initDataFor(3, 90000), BOT_TOKEN), null);
  assert.equal(checkInitData(initDataFor(3).replace('user=', 'x=1&user='), BOT_TOKEN), null);
  assert.equal(checkInitData('', BOT_TOKEN), null);
});

test('the Web App is read only', async () => {
  const jar = cookieJar();
  const boot = await jar.fetch('/app');
  assert.match(await boot.text(), /telegram-web-app\.js/);

  const bad = await jar.fetch('/app/auth', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ initData: initDataFor(3, 0, '999:other') })
  });
  assert.equal(bad.status, 401);
  const stranger = await jar.fetch('/app/auth', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ initData: initDataFor(777) })
  });
  assert.equal(stranger.status, 403);

  const good = await jar.fetch('/app/auth', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ initData: initDataFor(3) })
  });
  assert.equal(good.status, 200);

  const page = await (await jar.fetch('/app')).text();
  assert.match(page, /Web essay/);
  assert.match(page, /History/);
  assert.doesNotMatch(page, /<form/);

  for (const path of ['/app/a', '/app/a/1/delete', '/app/a/1/confirm', '/app/a/1/edit', '/app/groups', '/app/zone']) {
    const response = await jar.post(path, { title: 'x' });
    assert.equal(response.status, 403, path);
  }
  assert.equal((await jar.post('/app/zone/sync', { zone: 'Asia/Tashkent', back: '#/' })).status, 302);
  assert.equal((await env.service.getAssignment(dina.user_id, 1)).title, 'Web essay');
});

test('the site cookie does not open the Web App and the other way round', async () => {
  const jar = cookieJar();
  await login(jar, dina.user_id);
  const app = await jar.fetch('/app');
  assert.match(await app.text(), /\/app\/auth/);
});

test('tokens are signed', () => {
  const token = signToken({ uid: 5 }, 'a', 60);
  assert.equal(readToken(token, 'a').uid, 5);
  assert.equal(readToken(token, 'b'), null);
  assert.equal(readToken(`${token}x`, 'a'), null);
});
