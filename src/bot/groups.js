export function registerGroups({ command, service }) {
  command('groups', '', 'Your groups and subgroups', async (ctx) => {
    const groups = await service.listGroups(ctx.user.user_id);
    if (groups.length === 0) {
      return ctx.reply('You have no groups yet. Create one with /newgroup or join with /join.');
    }
    const lines = groups.map((group) => {
      const indent = group.parent_group_id ? '    ' : '';
      const code = group.invite_code ? `, code ${group.invite_code}` : '';
      return `${indent}#${group.group_id} ${group.name} (${group.my_role}${code})`;
    });
    return ctx.reply(lines.join('\n'));
  });

  command('newgroup', 'name', 'Create a group, you become its owner', async (ctx) => {
    const group = await service.createGroup(ctx.user.user_id, ctx.match);
    return ctx.reply(`Group #${group.group_id} "${group.name}" created.\nInvite code: ${group.invite_code}`);
  });

  command('newsubgroup', 'group_id name', 'Create a subgroup, for example one subject', async (ctx) => {
    const match = ctx.match.trim().match(/^(\d+)\s+(.+)$/);
    if (!match) {
      return ctx.reply('Use: /newsubgroup group_id name');
    }
    const group = await service.createSubgroup(ctx.user.user_id, Number(match[1]), match[2]);
    return ctx.reply(`Subgroup #${group.group_id} "${group.name}" created.\nInvite code: ${group.invite_code}`);
  });

  command('join', 'code', 'Join a group or subgroup with its invite code', async (ctx) => {
    const group = await service.joinByCode(ctx.user.user_id, ctx.match);
    return ctx.reply(`You joined "${group.name}".`);
  });
}
