import { Bot } from 'grammy';
import { AppError, translateError } from '../errors.js';
import { registerStart } from './start.js';
import { registerGroups } from './groups.js';
import { registerAssignments } from './assignments.js';
import { registerChanges } from './changes.js';
import { registerManage } from './manage.js';
import { registerReminders } from './reminders.js';
import { registerWeb } from './web.js';
import { esc } from './format.js';

const FORMATTED = new Set(['sendMessage', 'editMessageText']);

export function createBot({ token, service, config, botInfo }) {
  const bot = new Bot(token, botInfo ? { botInfo } : {});
  bot.api.config.use((previous, method, payload, signal) => {
    if (FORMATTED.has(method) && payload.parse_mode === undefined) {
      return previous(method, { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...payload }, signal);
    }
    return previous(method, payload, signal);
  });
  const commands = [];
  const flows = new Map();

  const env = {
    bot,
    service,
    config,
    commands,
    flows,
    command(name, usage, description, handler) {
      commands.push({ name, usage, description });
      bot.command(name, handler);
    }
  };

  async function reportError(ctx, error) {
    const known = translateError(error);
    if (!(known instanceof AppError)) {
      console.error(error);
    }
    const message = known instanceof AppError ? known.message : 'Something went wrong. Try again later.';
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery().catch(() => {});
    }
    await ctx.reply(`⚠️ ${esc(message)}`).catch(() => {});
  }

  bot.use(async (ctx, next) => {
    if (!ctx.from || ctx.from.is_bot) {
      return;
    }
    try {
      ctx.user = await service.registerUser({
        telegramId: ctx.from.id,
        fullName: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' '),
        username: ctx.from.username
      });
      if (ctx.message?.text?.startsWith('/')) {
        flows.delete(ctx.from.id);
      }
      await next();
    } catch (error) {
      await reportError(ctx, error);
    }
  });

  registerStart(env);
  registerGroups(env);
  registerAssignments(env);
  registerChanges(env);
  registerManage(env);
  registerReminders(env);
  registerWeb(env);

  bot.menuCommands = commands.map((item) => ({ command: item.name, description: item.description }));

  return bot;
}
