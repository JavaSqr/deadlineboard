import { InlineKeyboard } from 'grammy';

function roleLabel(member) {
  return member.owner_status ? 'teacher with owner status' : member.role;
}

export function registerManage({ bot, command, service }) {
  command('members', 'group_id', 'Members of a group with their ids', async (ctx) => {
    if (!/^\d+$/.test(ctx.match.trim())) {
      return ctx.reply('Use: /members group_id');
    }
    const members = await service.listMembers(ctx.user.user_id, Number(ctx.match.trim()));
    const lines = members.map((member) => `${member.user_id}. ${member.full_name} - ${roleLabel(member)}`);
    return ctx.reply(lines.join('\n') || 'No members.');
  });

  command('role', 'group_id user_id teacher|student', 'Owner: change the role of a member', async (ctx) => {
    const match = ctx.match.trim().match(/^(\d+)\s+(\d+)\s+(teacher|student)$/i);
    if (!match) {
      return ctx.reply('Use: /role group_id user_id teacher|student');
    }
    const member = await service.setRole(ctx.user.user_id, Number(match[1]), Number(match[2]), match[3].toLowerCase());
    return ctx.reply(`${member.full_name} is now a ${member.role}.`);
  });

  command('owner', 'group_id user_id on|off', 'Owner: give or take owner status of a teacher', async (ctx) => {
    const match = ctx.match.trim().match(/^(\d+)\s+(\d+)\s+(on|off)$/i);
    if (!match) {
      return ctx.reply('Use: /owner group_id user_id on|off');
    }
    const enabled = match[3].toLowerCase() === 'on';
    const member = await service.setOwnerStatus(ctx.user.user_id, Number(match[1]), Number(match[2]), enabled);
    return ctx.reply(`${member.full_name} ${enabled ? 'has' : 'no longer has'} owner status.`);
  });

  command('deletegroup', 'group_id', 'Owner: delete a group with all its data', async (ctx) => {
    if (!/^\d+$/.test(ctx.match.trim())) {
      return ctx.reply('Use: /deletegroup group_id');
    }
    const group = await service.getGroup(ctx.user.user_id, Number(ctx.match.trim()));
    const keyboard = new InlineKeyboard()
      .text('Yes, delete the group', `dgyes:${group.group_id}`)
      .text('No', 'cancel');
    return ctx.reply(`Delete "${group.name}" with its subgroups, assignments and history? This cannot be undone.`, { reply_markup: keyboard });
  });

  bot.callbackQuery(/^dgyes:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const group = await service.deleteGroup(ctx.user.user_id, Number(ctx.match[1]));
    await ctx.reply(`Group "${group.name}" deleted.`);
  });
}
