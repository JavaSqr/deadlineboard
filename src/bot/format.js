import { formatDate, timeLeft } from '../time.js';
import { describeRevision } from '../history.js';

export function groupPath(item) {
  return item.parent_name ? `${item.parent_name} / ${item.group_name}` : item.group_name;
}

export function status(assignment) {
  return assignment.confirmed_by ? 'confirmed' : 'not confirmed yet';
}

export function assignmentLine(assignment, now) {
  return `#${assignment.assignment_id} ${assignment.title} (${groupPath(assignment)})\n`
    + `    ${formatDate(assignment.deadline)}, ${timeLeft(assignment.deadline, now)}, ${status(assignment)}`;
}

export function assignmentDetails(assignment, now) {
  const lines = [
    `#${assignment.assignment_id} ${assignment.title}`,
    `Group: ${groupPath(assignment)}`,
    `Deadline: ${formatDate(assignment.deadline)} (${timeLeft(assignment.deadline, now)})`,
    `Added by: ${assignment.created_name}`,
    `Status: ${status(assignment)}${assignment.confirmed_name ? ` by ${assignment.confirmed_name}` : ''}`
  ];
  if (assignment.description) {
    lines.push(`Description: ${assignment.description}`);
  }
  return lines.join('\n');
}

export function assignmentList(assignments, now) {
  const upcoming = assignments.filter((item) => item.deadline > now);
  const overdue = assignments.filter((item) => item.deadline <= now).reverse().slice(0, 5);
  if (upcoming.length === 0 && overdue.length === 0) {
    return 'No assignments yet. Add one with /add.';
  }
  const parts = [];
  if (upcoming.length > 0) {
    parts.push(`Upcoming\n${upcoming.map((item) => assignmentLine(item, now)).join('\n')}`);
  } else {
    parts.push('Nothing is upcoming.');
  }
  if (overdue.length > 0) {
    parts.push(`Overdue\n${overdue.map((item) => assignmentLine(item, now)).join('\n')}`);
  }
  return parts.join('\n\n');
}

export function chunk(text, size = 3800) {
  const pieces = [];
  let current = '';
  for (const line of text.split('\n')) {
    if (current.length + line.length + 1 > size) {
      pieces.push(current);
      current = '';
    }
    current += `${current ? '\n' : ''}${line}`;
  }
  if (current) {
    pieces.push(current);
  }
  return pieces;
}

export function historyText(revisions, assignmentId) {
  if (revisions.length === 0) {
    return 'No history.';
  }
  const lines = revisions.map((revision) => {
    const who = revision.username ? `${revision.full_name} (@${revision.username})` : revision.full_name;
    return `${formatDate(revision.changed_at)} ${who} ${describeRevision(revision)}`;
  });
  return `History of #${assignmentId}\n${lines.join('\n')}`;
}
