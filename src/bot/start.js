import { InlineKeyboard } from 'grammy';
import { esc } from './format.js';

const SECTIONS = [
  ['📋', 'Deadlines', ['list', 'show', 'add', 'cancel', 'edit', 'delete', 'confirm', 'history']],
  ['👥', 'Groups', ['groups', 'newgroup', 'newsubgroup', 'join', 'members', 'role', 'owner', 'deletegroup']],
  ['⏰', 'Reminders', ['remind', 'reminders', 'unremind', 'quiet', 'timezone']],
  ['🌐', 'Website', ['login', 'app']]
];

export function registerStart({ bot, commands, config }) {
  function line(item) {
    const usage = item.usage ? ` <i>${esc(item.usage)}</i>` : '';
    return `/${item.name}${usage} - ${esc(item.description)}`;
  }

  function helpText() {
    const used = new Set();
    const blocks = SECTIONS.map(([icon, title, names]) => {
      const items = commands.filter((item) => names.includes(item.name));
      items.forEach((item) => used.add(item.name));
      return `${icon} <b>${title}</b>\n${items.map(line).join('\n')}`;
    });
    const rest = commands.filter((item) => !used.has(item.name));
    if (rest.length > 0) {
      blocks.push(`<b>Other</b>\n${rest.map(line).join('\n')}`);
    }
    return `${blocks.join('\n\n')}\n\n<i>Dates use your time zone (see /timezone): 2026-12-10 18:00 or 10.12.2026 18:00.</i>`;
  }

  function menu() {
    const keyboard = new InlineKeyboard().text('📋 My deadlines', 'menu:list').text('👥 My groups', 'menu:groups').row();
    if (config.publicUrl?.startsWith('https://')) {
      keyboard.webApp('📱 Open the app', `${config.publicUrl}/app`);
    }
    return keyboard.text('🌐 Website login', 'menu:login');
  }

  bot.command('start', (ctx) => ctx.reply(
    `💀 <b>DeadlineBoard</b>\n\nHello, ${esc(ctx.user.full_name)}! All deadlines of your groups in one place.\n\n${helpText()}`,
    { reply_markup: menu() }
  ));
  bot.command('help', (ctx) => ctx.reply(helpText(), { reply_markup: menu() }));
}
