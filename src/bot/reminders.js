import { describeMinutes, findZone, parseClock, parseMinutes, zoneLabel } from '../time.js';
import { esc } from './format.js';

export function registerReminders({ command, service }) {
  command('remind', 'time [assignment_id]', 'Remind me before deadlines, for example /remind 2h', async (ctx) => {
    const match = ctx.match.trim().match(/^(\S+)(?:\s+(\d+))?$/);
    const minutes = match ? parseMinutes(match[1]) : null;
    if (!minutes) {
      return ctx.reply('Use: /remind <i>time [assignment_id]</i>\nTime: 30m, 2h or 1d. Without an id it applies to all your assignments.');
    }
    const assignmentId = match[2] ? Number(match[2]) : null;
    const rule = await service.addRule(ctx.user.user_id, minutes, assignmentId);
    const target = assignmentId ? `assignment #${assignmentId}` : 'every assignment';
    return ctx.reply(`⏰ Reminder #${rule.rule_id}: ${describeMinutes(minutes)} before the deadline of ${target}.`);
  });

  command('reminders', '', 'Your reminders and quiet hours', async (ctx) => {
    const rules = await service.listRules(ctx.user.user_id);
    const lines = rules.map((rule) => {
      const target = rule.assignment_id ? `#${rule.assignment_id} ${esc(rule.title)}` : 'every assignment';
      return `• #${rule.rule_id}: ${describeMinutes(rule.minutes_before)} before ${target}`;
    });
    const quiet = ctx.user.quiet_from ? `Quiet hours: ${ctx.user.quiet_from.slice(0, 5)}-${ctx.user.quiet_to.slice(0, 5)}` : 'Quiet hours: off';
    return ctx.reply(`⏰ <b>Your reminders</b>\n\n${lines.join('\n') || 'No reminders. Add one with /remind 2h.'}\n\n🌙 ${quiet}`);
  });

  command('unremind', 'reminder_id', 'Delete a reminder', async (ctx) => {
    if (!/^\d+$/.test(ctx.match.trim())) {
      return ctx.reply('Use: /unremind <i>reminder_id</i>');
    }
    await service.removeRule(ctx.user.user_id, Number(ctx.match.trim()));
    return ctx.reply('🗑 Reminder deleted.');
  });

  command('quiet', 'HH:MM HH:MM | off', 'No reminders during these hours (your time zone)', async (ctx) => {
    const text = ctx.match.trim();
    if (text.toLowerCase() === 'off') {
      await service.setQuietHours(ctx.user.user_id, null, null);
      return ctx.reply('🔔 Quiet hours are off.');
    }
    const [from, to] = text.split(/\s+/).map(parseClock);
    if (!from || !to) {
      return ctx.reply('Use: /quiet 23:00 07:00 or /quiet off');
    }
    await service.setQuietHours(ctx.user.user_id, from, to);
    return ctx.reply(`🌙 Quiet hours: ${from}-${to}. Missed reminders are sent after they end.`);
  });

  command('timezone', '[Area/City | auto]', 'Your time zone, for example /timezone Europe/Moscow', async (ctx) => {
    const text = ctx.match.trim();
    if (!text) {
      const source = ctx.user.zone_auto ? 'taken from your device when you open the website or the app' : 'set by you';
      return ctx.reply(`🌍 Time zone: <b>${esc(zoneLabel(ctx.user.time_zone))}</b>\n<i>${source}</i>\n\n`
        + 'Change it: /timezone Europe/Moscow\nFollow your device again: /timezone auto');
    }
    if (text.toLowerCase() === 'auto') {
      await service.setTimeZone(ctx.user.user_id, ctx.user.time_zone, true);
      return ctx.reply('🌍 The time zone follows your device again. It updates the next time you open the website or the app.');
    }
    const zone = findZone(text);
    if (!zone) {
      return ctx.reply('⚠️ Unknown time zone. Use a name like Europe/Moscow, Asia/Tashkent or just Moscow.');
    }
    await service.setTimeZone(ctx.user.user_id, zone, false);
    return ctx.reply(`🌍 Time zone: <b>${esc(zoneLabel(zone))}</b>`);
  });
}
