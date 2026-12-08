import { formatDate } from './time.js';

function shown(value, zone) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(value || '') ? formatDate(new Date(value), zone) : value;
}

export function describeRevision(revision, zone) {
  switch (revision.field) {
    case 'created':
      return `added "${revision.new_value}"`;
    case 'title':
      return `renamed "${revision.old_value}" to "${revision.new_value}"`;
    case 'description':
      return 'changed the description';
    case 'deadline':
      return `moved the deadline from ${shown(revision.old_value, zone)} to ${shown(revision.new_value, zone)}`;
    case 'confirmed':
      return 'confirmed the assignment';
    case 'deleted':
      return 'deleted the assignment';
    default:
      return revision.field;
  }
}
