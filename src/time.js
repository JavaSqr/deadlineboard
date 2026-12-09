export const DEFAULT_ZONE = 'Asia/Tashkent';

const formatters = new Map();
let zoneList = null;

function formatter(zone) {
  let found = formatters.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    formatters.set(zone, found);
  }
  return found;
}

function parts(date, zone) {
  const result = {};
  for (const part of formatter(zone || DEFAULT_ZONE).formatToParts(date)) {
    result[part.type] = part.value;
  }
  return result;
}

export function zones() {
  if (!zoneList) {
    const list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [DEFAULT_ZONE];
    zoneList = list.includes('UTC') ? list : [...list, 'UTC'];
  }
  return zoneList;
}

export function findZone(text) {
  const value = String(text || '').trim().replace(/\s+/g, '_').toLowerCase();
  if (!value || value.length > 64) {
    return null;
  }
  const list = zones();
  const exact = list.find((zone) => zone.toLowerCase() === value);
  if (exact) {
    return exact;
  }
  try {
    const resolved = new Intl.DateTimeFormat('en-GB', { timeZone: text.trim() }).resolvedOptions().timeZone;
    if (list.includes(resolved)) {
      return resolved;
    }
  } catch {
  }
  const byCity = list.filter((zone) => zone.toLowerCase().endsWith(`/${value}`));
  return byCity.length === 1 ? byCity[0] : null;
}

export function offsetMinutes(date, zone) {
  const time = Math.floor(date.getTime() / 60000) * 60000;
  const p = parts(new Date(time), zone);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return Math.round((asUtc - time) / 60000);
}

export function zoneLabel(zone, date = new Date()) {
  const offset = offsetMinutes(date, zone);
  const sign = offset < 0 ? '-' : '+';
  const hours = Math.floor(Math.abs(offset) / 60);
  const mins = Math.abs(offset) % 60;
  return `${zone.replace(/_/g, ' ')}, UTC${sign}${hours}${mins ? `:${String(mins).padStart(2, '0')}` : ''}`;
}

export function formatDate(date, zone) {
  const p = parts(date, zone);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

export function toInputValue(date, zone) {
  return formatDate(date, zone).replace(' ', 'T');
}

export function minutesOfDay(date, zone) {
  const p = parts(date, zone);
  return Number(p.hour) * 60 + Number(p.minute);
}

export function parseDeadline(text, zone) {
  const value = String(text || '').trim();
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/);
  let year, month, day, hour, minute;
  if (match) {
    [, year, month, day, hour, minute] = match.map(Number);
  } else {
    match = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}) (\d{1,2}):(\d{2})$/);
    if (!match) {
      return null;
    }
    [, day, month, year, hour, minute] = match.map(Number);
  }
  const local = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(local);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day
      || hour > 23 || minute > 59) {
    return null;
  }
  let guess = local - offsetMinutes(new Date(local), zone) * 60000;
  guess = local - offsetMinutes(new Date(guess), zone) * 60000;
  return new Date(guess);
}

export function parseMinutes(text) {
  const match = String(text || '').trim().toLowerCase().match(/^(\d+)\s*(m|h|d)?$/);
  if (!match) {
    return null;
  }
  const factor = { m: 1, h: 60, d: 1440 }[match[2] || 'm'];
  const minutes = Number(match[1]) * factor;
  return minutes > 0 && minutes <= 60 * 24 * 365 ? minutes : null;
}

export function parseClock(text) {
  const match = String(text || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    return null;
  }
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function describeMinutes(total) {
  if (total % 1440 === 0) {
    return `${total / 1440} d`;
  }
  if (total % 60 === 0) {
    return `${total / 60} h`;
  }
  return `${total} min`;
}

export function timeLeft(deadline, now = new Date()) {
  const diff = deadline.getTime() - now.getTime();
  const minutes = Math.floor(Math.abs(diff) / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  let text;
  if (days > 0) {
    text = `${days}d ${hours}h`;
  } else if (hours > 0) {
    text = `${hours}h ${mins}m`;
  } else {
    text = `${mins}m`;
  }
  return diff >= 0 ? `${text} left` : `${text} overdue`;
}
