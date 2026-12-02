import { AppError, guarded } from '../errors.js';

const BASE_SQL = `
  SELECT a.assignment_id, a.group_id, a.title, a.description, a.deadline, a.created_by, a.confirmed_by,
         a.created_at, g.name AS group_name, p.name AS parent_name,
         cu.full_name AS created_name, ku.full_name AS confirmed_name,
         acc.is_manager, acc.is_teacher
  FROM assignment a
  JOIN student_group g ON g.group_id = a.group_id
  LEFT JOIN student_group p ON p.group_id = g.parent_group_id
  JOIN app_user cu ON cu.user_id = a.created_by
  LEFT JOIN app_user ku ON ku.user_id = a.confirmed_by
  CROSS JOIN LATERAL group_access(a.group_id, $1) acc
  WHERE a.deleted_at IS NULL AND acc.is_member`;

function decorate(row, userId) {
  const canEdit = row.created_by === userId || row.is_manager;
  return {
    ...row,
    can_edit: canEdit,
    can_delete: canEdit,
    can_confirm: !row.confirmed_by && (row.is_manager || row.is_teacher)
  };
}

function cleanTitle(title) {
  const value = String(title || '').trim();
  if (value.length < 1 || value.length > 150) {
    throw new AppError('The title must have 1 to 150 characters.');
  }
  return value;
}

function cleanDescription(description) {
  const value = String(description || '').trim();
  return value === '' || value === '-' ? null : value;
}

function checkDeadline(deadline) {
  if (!(deadline instanceof Date) || Number.isNaN(deadline.getTime())) {
    throw new AppError('The date is not valid.');
  }
  if (deadline.getTime() <= Date.now()) {
    throw new AppError('The deadline must be in the future.');
  }
}

export function assignmentsService(db) {
  async function fetchOne(client, userId, assignmentId) {
    const { rows } = await client.query(`${BASE_SQL} AND a.assignment_id = $2`, [userId, assignmentId]);
    if (!rows[0]) {
      throw new AppError('Assignment not found.');
    }
    return decorate(rows[0], userId);
  }

  return {
    async listAssignments(userId, groupId = null) {
      const params = [userId];
      let filter = '';
      if (groupId) {
        params.push(Number(groupId));
        filter = ' AND (a.group_id = $2 OR g.parent_group_id = $2)';
      }
      const { rows } = await db.query(`${BASE_SQL}${filter} ORDER BY a.deadline`, params);
      return rows.map((row) => decorate(row, userId));
    },

    getAssignment(userId, assignmentId) {
      return fetchOne(db, userId, Number(assignmentId));
    },

    async addAssignment(userId, { groupId, title, description, deadline }) {
      const cleanedTitle = cleanTitle(title);
      checkDeadline(deadline);
      return guarded(() => db.withUser(userId, async (client) => {
        const { rows: access } = await client.query('SELECT * FROM group_access($1, $2)', [Number(groupId), userId]);
        if (!access[0].is_member) {
          throw new AppError('Group not found.');
        }
        const confirmedBy = access[0].is_manager || access[0].is_teacher ? userId : null;
        const { rows } = await client.query(
          `INSERT INTO assignment (group_id, title, description, deadline, created_by, confirmed_by)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING assignment_id`,
          [Number(groupId), cleanedTitle, cleanDescription(description), deadline, userId, confirmedBy]
        );
        return fetchOne(client, userId, rows[0].assignment_id);
      }));
    }
  };
}

export { BASE_SQL, decorate, cleanTitle, cleanDescription, checkDeadline };
