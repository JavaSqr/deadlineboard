import cron from 'node-cron';
import { formatDate, minutesOfDay, timeLeft } from './time.js';
import { esc, groupPath, marker } from './bot/format.js';

function clockToMinutes(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function isQuiet(item, now) {
  if (!item.quiet_from || !item.quiet_to) {
    return false;
  }
  const current = minutesOfDay(now, item.time_zone);
  const from = clockToMinutes(item.quiet_from);
  const to = clockToMinutes(item.quiet_to);
  return from <= to ? current >= from && current < to : current >= from || current < to;
}

export function reminderText(item, now) {
  return `⏰ <b>Reminder</b>\n\n`
    + `${marker(item.deadline, now)} <b>${esc(item.title)}</b>\n<i>${esc(groupPath(item))}</i>\n\n`
    + `⏳ <b>${timeLeft(item.deadline, now)}</b>\n📅 Deadline: ${formatDate(item.deadline, item.time_zone)}\n\n`
    + `<i>Details: /show ${item.assignment_id}</i>`;
}

export function createReminders({ service, send }) {
  let running = false;

  async function tick(now = new Date()) {
    if (running) {
      return 0;
    }
    running = true;
    try {
      const groups = new Map();
      for (const item of await service.dueReminders(now)) {
        const key = `${item.user_id}:${item.assignment_id}`;
        if (!groups.has(key)) {
          groups.set(key, []);
        }
        groups.get(key).push(item);
      }
      let sent = 0;
      for (const items of groups.values()) {
        const first = items[0];
        if (isQuiet(first, now)) {
          continue;
        }
        const claimed = await service.claimReminders(items.map((item) => item.rule_id), first.assignment_id, first.deadline);
        if (!claimed) {
          continue;
        }
        try {
          await send(first.telegram_id, reminderText(first, now));
          sent += 1;
        } catch (error) {
          console.error(`reminder for ${first.telegram_id} failed: ${error.message}`);
        }
      }
      return sent;
    } finally {
      running = false;
    }
  }

  function start() {
    return cron.schedule('* * * * *', () => {
      tick().catch((error) => console.error(error));
    });
  }

  return { tick, start };
}
