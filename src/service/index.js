import { usersService } from './users.js';
import { groupsService } from './groups.js';
import { assignmentsService } from './assignments.js';
import { remindersService } from './reminders.js';

export function createService(db) {
  const service = {
    ...usersService(db),
    ...groupsService(db),
    ...assignmentsService(db),
    ...remindersService(db)
  };

  service.board = async (userId) => {
    const [user, groups, assignments, members, history] = await Promise.all([
      service.userById(userId),
      service.listGroups(userId),
      service.listAssignments(userId),
      service.allMembers(userId),
      service.allHistory(userId)
    ]);
    return { user, groups, assignments, members, history };
  };

  return service;
}
