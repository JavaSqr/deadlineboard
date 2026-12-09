import { parseDeadline } from '../time.js';
import { assignmentDetails, esc, historyText } from './format.js';
import { actionKeyboard, yesNoKeyboard } from './keyboards.js';

const FIELDS = ['title', 'description', 'deadline'];

function idFrom(text) {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : null;
}

export function registerChanges({ bot, command, service }) {
  async function confirm(ctx, id) {
    const assignment = await service.confirmAssignment(ctx.user.user_id, id);
    return ctx.reply(`✅ <b>Confirmed.</b>\n\n${assignmentDetails(assignment, new Date(), ctx.user.time_zone)}`);
  }

  async function history(ctx, id) {
    const revisions = await service.assignmentHistory(ctx.user.user_id, id);
    return ctx.reply(historyText(revisions, id, ctx.user.time_zone));
  }

  command('edit', 'id title|description|deadline new value', 'Change an assignment', async (ctx) => {
    const match = ctx.match.trim().match(/^(\d+)\s+(\w+)\s+([\s\S]+)$/);
    if (!match || !FIELDS.includes(match[2])) {
      return ctx.reply('Use: /edit <i>id title|description|deadline new value</i>');
    }
    const [, id, field, value] = match;
    const changes = {};
    if (field === 'deadline') {
      const deadline = parseDeadline(value, ctx.user.time_zone);
      if (!deadline) {
        return ctx.reply(`⚠️ The date is not valid. Use YYYY-MM-DD HH:MM or DD.MM.YYYY HH:MM (${ctx.user.time_zone.replace(/_/g, ' ')} time).`);
      }
      changes.deadline = deadline;
    } else {
      changes[field] = value;
    }
    const assignment = await service.editAssignment(ctx.user.user_id, Number(id), changes);
    return ctx.reply(`✏️ <b>Changed.</b>\n\n${assignmentDetails(assignment, new Date(), ctx.user.time_zone)}`, { reply_markup: actionKeyboard(assignment) });
  });

  command('delete', 'id', 'Delete an assignment (the history stays)', async (ctx) => {
    const id = idFrom(ctx.match);
    if (!id) {
      return ctx.reply('Use: /delete id');
    }
    const assignment = await service.getAssignment(ctx.user.user_id, id);
    return ctx.reply(`🗑 Delete "${esc(assignment.title)}"?\n<i>The history stays.</i>`, { reply_markup: yesNoKeyboard(`delyes:${id}`) });
  });

  command('confirm', 'id', 'Confirm an assignment (teachers and owners)', async (ctx) => {
    const id = idFrom(ctx.match);
    return id ? confirm(ctx, id) : ctx.reply('Use: /confirm id');
  });

  command('history', 'id', 'Who changed an assignment and when', async (ctx) => {
    const id = idFrom(ctx.match);
    return id ? history(ctx, id) : ctx.reply('Use: /history id');
  });

  bot.callbackQuery(/^conf:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await confirm(ctx, Number(ctx.match[1]));
  });

  bot.callbackQuery(/^hist:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await history(ctx, Number(ctx.match[1]));
  });

  bot.callbackQuery(/^del:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const assignment = await service.getAssignment(ctx.user.user_id, Number(ctx.match[1]));
    await ctx.reply(`🗑 Delete "${esc(assignment.title)}"?\n<i>The history stays.</i>`, { reply_markup: yesNoKeyboard(`delyes:${assignment.assignment_id}`) });
  });

  bot.callbackQuery(/^delyes:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const assignment = await service.deleteAssignment(ctx.user.user_id, Number(ctx.match[1]));
    await ctx.reply(`🗑 Deleted "${esc(assignment.title)}".`);
  });

  bot.callbackQuery('cancel', async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply('Cancelled.');
  });
}
