import { InlineKeyboard } from 'grammy';
import { parseDeadline } from '../time.js';
import { assignmentDetails, assignmentList, chunk } from './format.js';
import { actionKeyboard } from './keyboards.js';

function dateHint(ctx) {
  return `Use YYYY-MM-DD HH:MM or DD.MM.YYYY HH:MM (${ctx.user.time_zone.replace(/_/g, ' ')} time, change it with /timezone).`;
}

export function registerAssignments({ bot, command, service, flows }) {
  async function create(ctx, groupId, title, dateText, description) {
    const deadline = parseDeadline(dateText, ctx.user.time_zone);
    if (!deadline) {
      return ctx.reply(`⚠️ The date is not valid. ${dateHint(ctx)}`);
    }
    const assignment = await service.addAssignment(ctx.user.user_id, { groupId, title, description, deadline });
    const note = assignment.confirmed_by ? '' : '\n\n<i>A teacher still has to confirm it.</i>';
    return ctx.reply(`✅ <b>Added.</b>\n\n${assignmentDetails(assignment, new Date(), ctx.user.time_zone)}${note}`, { reply_markup: actionKeyboard(assignment) });
  }

  command('add', '[group_id | title | date | description]', 'Add an assignment', async (ctx) => {
    const text = ctx.match.trim();
    if (text) {
      const [groupText, title, dateText, ...rest] = text.split('|').map((part) => part.trim());
      if (!/^\d+$/.test(groupText) || !title || !dateText) {
        return ctx.reply('Use: /add <i>group_id | title | date | description</i>\nOr send /add and answer the questions.');
      }
      return create(ctx, Number(groupText), title, dateText, rest.join(' | '));
    }
    const groups = await service.listGroups(ctx.user.user_id);
    if (groups.length === 0) {
      return ctx.reply('Create or join a group first.');
    }
    const keyboard = new InlineKeyboard();
    groups.forEach((group, index) => {
      if (index > 0) {
        keyboard.row();
      }
      keyboard.text(group.parent_name ? `${group.parent_name} / ${group.name}` : group.name, `addg:${group.group_id}`);
    });
    return ctx.reply('➕ <b>New assignment</b>\n\nChoose a group:', { reply_markup: keyboard });
  });

  bot.callbackQuery(/^addg:(\d+)$/, async (ctx) => {
    flows.set(ctx.from.id, { step: 'title', groupId: Number(ctx.match[1]) });
    await ctx.answerCallbackQuery();
    await ctx.reply('✏️ Send the title.\n<i>Send /cancel to stop.</i>');
  });

  command('cancel', '', 'Stop adding an assignment', (ctx) => ctx.reply('Cancelled.'));

  async function sendList(ctx, groupId) {
    const assignments = await service.listAssignments(ctx.user.user_id, groupId);
    for (const piece of chunk(assignmentList(assignments, new Date(), ctx.user.time_zone))) {
      await ctx.reply(piece);
    }
  }

  command('list', '[group_id]', 'Deadlines sorted by time left', (ctx) => {
    const groupId = /^\d+$/.test(ctx.match.trim()) ? Number(ctx.match.trim()) : null;
    return sendList(ctx, groupId);
  });

  bot.callbackQuery('menu:list', async (ctx) => {
    await ctx.answerCallbackQuery();
    await sendList(ctx, null);
  });

  command('show', 'id', 'Show one assignment', async (ctx) => {
    if (!/^\d+$/.test(ctx.match.trim())) {
      return ctx.reply('Use: /show id');
    }
    const assignment = await service.getAssignment(ctx.user.user_id, Number(ctx.match.trim()));
    return ctx.reply(assignmentDetails(assignment, new Date(), ctx.user.time_zone), { reply_markup: actionKeyboard(assignment) });
  });

  bot.on('message:text', async (ctx, next) => {
    const flow = flows.get(ctx.from.id);
    if (!flow || ctx.message.text.startsWith('/')) {
      return next();
    }
    const text = ctx.message.text.trim();
    if (flow.step === 'title') {
      flows.set(ctx.from.id, { ...flow, step: 'deadline', title: text });
      return ctx.reply(`📅 When is the deadline?\n<i>${dateHint(ctx)}</i>`);
    }
    if (flow.step === 'deadline') {
      if (!parseDeadline(text, ctx.user.time_zone)) {
        return ctx.reply(`⚠️ The date is not valid. ${dateHint(ctx)}`);
      }
      flows.set(ctx.from.id, { ...flow, step: 'description', deadlineText: text });
      return ctx.reply('📝 Send a description, or "-" for none.');
    }
    flows.delete(ctx.from.id);
    return create(ctx, flow.groupId, flow.title, flow.deadlineText, text);
  });
}
