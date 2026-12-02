export function describeRevision(revision) {
  switch (revision.field) {
    case 'created':
      return `added "${revision.new_value}"`;
    case 'title':
      return `renamed "${revision.old_value}" to "${revision.new_value}"`;
    case 'description':
      return 'changed the description';
    case 'deadline':
      return `moved the deadline from ${revision.old_value} to ${revision.new_value}`;
    case 'confirmed':
      return 'confirmed the assignment';
    case 'deleted':
      return 'deleted the assignment';
    default:
      return revision.field;
  }
}
