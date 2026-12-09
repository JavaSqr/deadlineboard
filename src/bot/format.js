import { formatDate, timeLeft } from '../time.js';
import { describeRevision } from '../history.js';

const HOUR = 3600000;

export function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function groupPath(item) {
  return item.parent_name ? `${item.parent_name} / ${item.group_name}` : item.group_name;
}

export function status(assignment) {
  return assignment.confirmed_by ? 'confirmed' : 'not confirmed yet';
}

export function marker(deadline, now) {
  const left = deadline - now;
  if (left <= 0) {
    return '💀';
  }
  if (left < 24 * HOUR) {
    return '🔴';
  }
  if (left < 72 * HOUR) {
    return '🟠';
  }
  return '🟤';
}

export function assignmentLine(assignment, now, zone) {
  return `${marker(assignment.deadline, now)} <b>${esc(assignment.title)}</b>  #${assignment.assignment_id}\n`
    + `<i>${esc(groupPath(assignment))}</i>\n`
    + `<b>${timeLeft(assignment.deadline, now)}</b> · ${formatDate(assignment.deadline, zone)} · ${status(assignment)}`;
}

export function assignmentDetails(assignment, now, zone) {
  const confirmed = assignment.confirmed_name ? ` by ${esc(assignment.confirmed_name)}` : '';
  const lines = [
    `${marker(assignment.deadline, now)} <b>${esc(assignment.title)}</b>`,
    `<i>${esc(groupPath(assignment))}</i> · #${assignment.assignment_id}`,
    '',
    `⏳ <b>${timeLeft(assignment.deadline, now)}</b>`,
    `📅 Deadline: ${formatDate(assignment.deadline, zone)}`,
    `👤 Added by: ${esc(assignment.created_name)}`,
    `${assignment.confirmed_by ? '✅' : '⌛'} Status: ${status(assignment)}${confirmed}`
  ];
  if (assignment.description) {
    lines.push('', '📝 Description:', `<blockquote>${esc(assignment.description)}</blockquote>`);
  }
  return lines.join('\n');
}

export function assignmentList(assignments, now, zone) {
  const upcoming = assignments.filter((item) => item.deadline > now);
  const overdue = assignments.filter((item) => item.deadline <= now).reverse().slice(0, 5);
  if (upcoming.length === 0 && overdue.length === 0) {
    return 'No assignments yet. Add one with /add.';
  }
  const parts = [];
  if (upcoming.length > 0) {
    parts.push(`📋 <b>Upcoming</b> (${upcoming.length})\n\n${upcoming.map((item) => assignmentLine(item, now, zone)).join('\n\n')}`);
  } else {
    parts.push('Nothing is upcoming.');
  }
  if (overdue.length > 0) {
    parts.push(`<b>Overdue</b>\n\n${overdue.map((item) => assignmentLine(item, now, zone)).join('\n\n')}`);
  }
  parts.push(`<i>Open one with /show id, for example /show ${(upcoming[0] || overdue[0]).assignment_id}</i>`);
  return parts.join('\n\n');
}

export function chunk(text, size = 3800) {
  const pieces = [];
  let current = '';
  for (const block of text.split('\n\n')) {
    if (current && current.length + block.length + 2 > size) {
      pieces.push(current);
      current = '';
    }
    current += `${current ? '\n\n' : ''}${block}`;
  }
  if (current) {
    pieces.push(current);
  }
  return pieces;
}

export function historyText(revisions, assignmentId, zone) {
  if (revisions.length === 0) {
    return 'No history.';
  }
  const lines = revisions.map((revision) => {
    const who = revision.username ? `${revision.full_name} (@${revision.username})` : revision.full_name;
    return `<code>${formatDate(revision.changed_at, zone)}</code>\n${esc(who)} ${esc(describeRevision(revision, zone))}`;
  });
  return `🕓 <b>History of #${assignmentId}</b>\n\n${lines.join('\n\n')}`;
}
