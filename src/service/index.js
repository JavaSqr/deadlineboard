import { usersService } from './users.js';
import { groupsService } from './groups.js';
import { assignmentsService } from './assignments.js';

export function createService(db) {
  return {
    ...usersService(db),
    ...groupsService(db),
    ...assignmentsService(db)
  };
}
