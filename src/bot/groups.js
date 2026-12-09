import { esc } from './format.js';

function groupBlock(group) {
  const name = group.parent_name ? `${group.parent_name} / ${group.name}` : group.name;
  const code = group.invite_code ? ` · invite <code>${group.invite_code}</code>` : '';
  return `${group.parent_group_id ? '📘' : '📚'} <b>${esc(name)}</b>  #${group.group_id}\n${group.my_role}${code}`;
}

export function registerGroups({ bot, command, service }) {
  async function sendGroups(ctx) {
    const groups = await service.listGroups(ctx.user.user_id);
    if (groups.length === 0) {
      return ctx.reply('You have no groups yet. Create one with /newgroup or join with /join.');
    }
    return ctx.reply(`👥 <b>Your groups</b>\n\n${groups.map(groupBlock).join('\n\n')}`);
  }

  command('groups', '', 'Your groups and subgroups', sendGroups);

  bot.callbackQuery('menu:groups', async (ctx) => {
    await ctx.answerCallbackQuery();
    await sendGroups(ctx);
  });

  command('newgroup', 'name', 'Create a group, you become its owner', async (ctx) => {
    const group = await service.createGroup(ctx.user.user_id, ctx.match);
    return ctx.reply(
      `✅ Group #${group.group_id} "${esc(group.name)}" created.\n\n`
      + `Invite code: <code>${group.invite_code}</code>\n<i>Others join with /join ${group.invite_code}</i>`
    );
  });

  command('newsubgroup', 'group_id name', 'Create a subgroup, for example one subject', async (ctx) => {
    const match = ctx.match.trim().match(/^(\d+)\s+(.+)$/);
    if (!match) {
      return ctx.reply('Use: /newsubgroup <i>group_id name</i>');
    }
    const group = await service.createSubgroup(ctx.user.user_id, Number(match[1]), match[2]);
    return ctx.reply(
      `✅ Subgroup #${group.group_id} "${esc(group.name)}" created.\n\n`
      + `Invite code: <code>${group.invite_code}</code>\n<i>Others join with /join ${group.invite_code}</i>`
    );
  });

  command('join', 'code', 'Join a group or subgroup with its invite code', async (ctx) => {
    const group = await service.joinByCode(ctx.user.user_id, ctx.match);
    return ctx.reply(`🎉 You joined "${esc(group.name)}".\n<i>See its deadlines with /list</i>`);
  });
}
