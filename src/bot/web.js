import { InlineKeyboard } from 'grammy';
import { loginLink } from '../auth.js';

export function registerWeb({ command, config }) {
  command('login', '', 'Get a link to sign in to the website', (ctx) => ctx.reply(
    `Open this link to sign in to the website (valid for 10 minutes):\n${loginLink(config, ctx.user.user_id)}`
  ));

  command('app', '', 'Open the read-only Telegram Web App', (ctx) => {
    if (!config.publicUrl.startsWith('https://')) {
      return ctx.reply('The Web App needs an https address. Set PUBLIC_URL to an https address first.');
    }
    const keyboard = new InlineKeyboard().webApp('Open DeadlineBoard', `${config.publicUrl}/app`);
    return ctx.reply('Your deadlines, read only:', { reply_markup: keyboard });
  });
}
