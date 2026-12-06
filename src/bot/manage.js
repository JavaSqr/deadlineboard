import { InlineKeyboard } from 'grammy';
import { esc } from './format.js';

const ICONS = { owner: '👑', teacher: '🎓', student: '🧑‍🎓' };

function roleLabel(member) {
  return member.owner_status ? 'teacher with owner status' : member.role;
}

export function registerManage({ bot, command, service }) {
  command('members', 'group_id', 'Members of a group with their ids', async (ctx) => {
    if (!/^\d+$/.test(ctx.match.trim())) {
      return ctx.reply('Use: /members <i>group_id</i>');
    }
    const group = await service.getGroup(ctx.user.user_id, Number(ctx.match.trim()));
    const members = await service.listMembers(ctx.user.user_id, group.group_id);
    const lines = members.map((member) => `${ICONS[member.role] || '•'} ${member.user_id}. ${esc(member.full_name)} - ${roleLabel(member)}`);
    const title = group.parent_name ? `${group.parent_name} / ${group.name}` : group.name;
    return ctx.reply(`👥 <b>${esc(title)}</b>\n\n${lines.join('\n') || 'No members.'}\n\n<i>The number is the user id for /role and /owner.</i>`);
  });

  command('role', 'group_id user_id teacher|student', 'Owner: change the role of a member', async (ctx) => {
    const match = ctx.match.trim().match(/^(\d+)\s+(\d+)\s+(teacher|student)$/i);
    if (!match) {
      return ctx.reply('Use: /role <i>group_id user_id teacher|student</i>');
    }
    const member = await service.setRole(ctx.user.user_id, Number(match[1]), Number(match[2]), match[3].toLowerCase());
    return ctx.reply(`${ICONS[member.role] || '✅'} ${esc(member.full_name)} is now a ${member.role}.`);
  });

  command('owner', 'group_id user_id on|off', 'Owner: give or take owner status of a teacher', async (ctx) => {
    const match = ctx.match.trim().match(/^(\d+)\s+(\d+)\s+(on|off)$/i);
    if (!match) {
      return ctx.reply('Use: /owner <i>group_id user_id on|off</i>');
    }
    const enabled = match[3].toLowerCase() === 'on';
    const member = await service.setOwnerStatus(ctx.user.user_id, Number(match[1]), Number(match[2]), enabled);
    return ctx.reply(`👑 ${esc(member.full_name)} ${enabled ? 'has' : 'no longer has'} owner status.`);
  });

  command('deletegroup', 'group_id', 'Owner: delete a group with all its data', async (ctx) => {
    if (!/^\d+$/.test(ctx.match.trim())) {
      return ctx.reply('Use: /deletegroup <i>group_id</i>');
    }
    const group = await service.getGroup(ctx.user.user_id, Number(ctx.match.trim()));
    const keyboard = new InlineKeyboard()
      .text('Yes, delete the group', `dgyes:${group.group_id}`)
      .text('No', 'cancel');
    return ctx.reply(
      `🗑 Delete "${esc(group.name)}" with its subgroups, assignments and history?\n<b>This cannot be undone.</b>`,
      { reply_markup: keyboard }
    );
  });

  bot.callbackQuery(/^dgyes:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const group = await service.deleteGroup(ctx.user.user_id, Number(ctx.match[1]));
    await ctx.reply(`🗑 Group "${esc(group.name)}" deleted.`);
  });
}
