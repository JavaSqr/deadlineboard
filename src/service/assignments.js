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
    },

    async editAssignment(userId, assignmentId, changes) {
      return guarded(() => db.withUser(userId, async (client) => {
        const current = await fetchOne(client, userId, Number(assignmentId));
        if (!current.can_edit) {
          throw new AppError('Only the author, the owner or a teacher with owner status can change this assignment.');
        }
        const sets = [];
        const params = [current.assignment_id];
        if (changes.title !== undefined) {
          params.push(cleanTitle(changes.title));
          sets.push(`title = $${params.length}`);
        }
        if (changes.description !== undefined) {
          params.push(cleanDescription(changes.description));
          sets.push(`description = $${params.length}`);
        }
        if (changes.deadline !== undefined) {
          checkDeadline(changes.deadline);
          params.push(changes.deadline);
          sets.push(`deadline = $${params.length}`);
        }
        if (sets.length === 0) {
          throw new AppError('Nothing to change.');
        }
        await client.query(`UPDATE assignment SET ${sets.join(', ')} WHERE assignment_id = $1`, params);
        return fetchOne(client, userId, current.assignment_id);
      }));
    },

    async deleteAssignment(userId, assignmentId) {
      return guarded(() => db.withUser(userId, async (client) => {
        const current = await fetchOne(client, userId, Number(assignmentId));
        if (!current.can_delete) {
          throw new AppError('Only the author, the owner or a teacher with owner status can delete this assignment.');
        }
        await client.query('UPDATE assignment SET deleted_at = now() WHERE assignment_id = $1', [current.assignment_id]);
        return current;
      }));
    },

    async confirmAssignment(userId, assignmentId) {
      return guarded(() => db.withUser(userId, async (client) => {
        const current = await fetchOne(client, userId, Number(assignmentId));
        if (current.confirmed_by) {
          throw new AppError('This assignment is already confirmed.');
        }
        if (!current.can_confirm) {
          throw new AppError('Only a teacher or the owner can confirm an assignment.');
        }
        await client.query('UPDATE assignment SET confirmed_by = $2 WHERE assignment_id = $1', [current.assignment_id, userId]);
        return fetchOne(client, userId, current.assignment_id);
      }));
    },

    async allHistory(userId) {
      const { rows } = await db.query(
        `SELECT v.assignment_id, v.changed_at, u.full_name, u.username, v.field, v.old_value, v.new_value,
                cu.full_name AS confirmed_name
         FROM assignment_revision v
         JOIN assignment a ON a.assignment_id = v.assignment_id
         CROSS JOIN LATERAL group_access(a.group_id, $1) acc
         JOIN app_user u ON u.user_id = v.changed_by
         LEFT JOIN app_user cu ON cu.user_id = (CASE WHEN v.field = 'confirmed' THEN v.new_value::INT END)
         WHERE a.deleted_at IS NULL AND acc.is_member
         ORDER BY v.revision_id`,
        [userId]
      );
      return rows;
    },

    async assignmentHistory(userId, assignmentId) {
      const current = await fetchOne(db, userId, Number(assignmentId));
      const { rows } = await db.query(
        `SELECT v.changed_at, u.full_name, u.username, v.field, v.old_value, v.new_value, cu.full_name AS confirmed_name
         FROM assignment_revision v
         JOIN app_user u ON u.user_id = v.changed_by
         LEFT JOIN app_user cu ON cu.user_id = (CASE WHEN v.field = 'confirmed' THEN v.new_value::INT END)
         WHERE v.assignment_id = $1
         ORDER BY v.revision_id`,
        [current.assignment_id]
      );
      return rows;
    }
  };
}

export { BASE_SQL, decorate, cleanTitle, cleanDescription, checkDeadline };
