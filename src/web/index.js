import express from 'express';
import ejs from 'ejs';
import { fileURLToPath } from 'node:url';
import { AppError, translateError } from '../errors.js';
import { checkInitData, parseCookies, readToken, signToken } from '../auth.js';
import { makePages } from './pages.js';

const WEEK = 7 * 24 * 3600;

export function createWeb({ service, config }) {
  const app = express();
  const secure = config.publicUrl.startsWith('https://');

  app.engine('ejs', (file, options, callback) => ejs.renderFile(file, options, callback));
  app.set('view engine', 'ejs');
  app.set('views', fileURLToPath(new URL('./views/', import.meta.url)));
  app.use(express.static(fileURLToPath(new URL('./public/', import.meta.url))));
  app.get('/health', (req, res) => res.type('text').send('ok'));
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());

  function setCookie(res, name, uid, options) {
    const token = signToken({ uid }, config.sessionSecret, WEEK);
    const parts = [`${name}=${token}`, 'HttpOnly', `Max-Age=${WEEK}`, `Path=${options.path}`, `SameSite=${options.sameSite}`];
    if (options.secure) {
      parts.push('Secure');
    }
    res.append('Set-Cookie', parts.join('; '));
  }

  const siteCookie = { path: '/', sameSite: 'Lax', secure };
  const appCookie = { path: '/app', sameSite: secure ? 'None' : 'Lax', secure };

  function authenticate(cookieName, onMissing) {
    return async (req, res, next) => {
      const payload = readToken(parseCookies(req.headers.cookie)[cookieName], config.sessionSecret);
      const user = payload ? await service.userById(payload.uid) : null;
      if (!user) {
        return onMissing(req, res);
      }
      req.user = user;
      next();
    };
  }

  app.get('/login', async (req, res) => {
    const payload = readToken(req.query.t, config.sessionSecret);
    const user = payload ? await service.userById(payload.uid) : null;
    if (!user) {
      return res.status(401).render('login', { title: 'Sign in', base: '', readonly: true, user: null, msg: '', err: '', helpers: {} });
    }
    setCookie(res, 'sid', user.user_id, siteCookie);
    res.redirect('/');
  });

  app.get('/logout', (req, res) => {
    res.append('Set-Cookie', 'sid=; Max-Age=0; Path=/');
    res.redirect('/login');
  });

  if (config.devLogin) {
    app.get('/dev-login', async (req, res) => {
      const user = await service.userByTelegram(Number(req.query.tg));
      if (!user) {
        return res.status(404).send('Unknown user');
      }
      setCookie(res, 'sid', user.user_id, siteCookie);
      setCookie(res, 'app_sid', user.user_id, appCookie);
      res.redirect(req.query.to === 'app' ? '/app' : '/');
    });
  }

  app.post('/app/auth', async (req, res) => {
    const telegramUser = checkInitData(req.body?.initData, config.botToken);
    if (!telegramUser) {
      return res.status(401).send('Telegram did not confirm who you are.');
    }
    const user = await service.userByTelegram(telegramUser.id);
    if (!user) {
      return res.status(403).send('Send /start to the bot first.');
    }
    setCookie(res, 'app_sid', user.user_id, appCookie);
    res.json({ ok: true });
  });

  app.use('/app', authenticate('app_sid', (req, res) => {
    if (req.method === 'GET') {
      return res.render('appboot', { title: 'DeadlineBoard' });
    }
    return res.status(401).send('Not signed in.');
  }), makePages({ service, readonly: true, base: '/app' }));

  app.use('/', authenticate('sid', (req, res) => {
    res.status(401).render('login', { title: 'Sign in', base: '', readonly: true, user: null, msg: '', err: '', helpers: {} });
  }), makePages({ service, readonly: false, base: '' }));

  app.use((error, req, res, next) => {
    const known = translateError(error);
    if (known instanceof AppError) {
      const status = /not found/i.test(known.message) ? 404 : 400;
      return res.status(status).render('error', {
        title: 'Error', message: known.message, base: req.baseUrl || '', readonly: true, user: req.user || null, msg: '', err: '', helpers: {}
      });
    }
    console.error(error);
    res.status(500).send('Something went wrong.');
  });

  return app;
}
