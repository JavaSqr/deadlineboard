import { InlineKeyboard } from 'grammy';
import { loginLink } from '../auth.js';
import { esc } from './format.js';

export function registerWeb({ bot, command, config }) {
  function sendLogin(ctx) {
    const link = loginLink(config, ctx.user.user_id);
    const head = '🔑 <b>Website sign-in</b>\n\n';
    const foot = '\n<i>The link works for 10 minutes. Do not share it.</i>';
    if (!link.startsWith('https://')) {
      return ctx.reply(`${head}Open this link to sign in:\n${esc(link)}${foot}`);
    }
    const keyboard = new InlineKeyboard().url('🌐 Sign in to the website', link);
    return ctx.reply(`${head}Press the button to sign in.${foot}`, { reply_markup: keyboard });
  }

  command('login', '', 'Get a link to sign in to the website', sendLogin);

  bot.callbackQuery('menu:login', async (ctx) => {
    await ctx.answerCallbackQuery();
    await sendLogin(ctx);
  });

  command('app', '', 'Open the read-only Telegram Web App', (ctx) => {
    if (!config.publicUrl.startsWith('https://')) {
      return ctx.reply('The Web App needs an https address. Set PUBLIC_URL to an https address first.');
    }
    const keyboard = new InlineKeyboard().webApp('📱 Open DeadlineBoard', `${config.publicUrl}/app`);
    return ctx.reply('📱 <b>DeadlineBoard app</b>\n\nYour deadlines and their history, read only.', { reply_markup: keyboard });
  });
}
