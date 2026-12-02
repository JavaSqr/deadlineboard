import { randomInt } from 'node:crypto';
import { AppError, guarded } from '../errors.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode() {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

function cleanName(name) {
  const value = String(name || '').trim();
  if (value.length < 1 || value.length > 100) {
    throw new AppError('The name must have 1 to 100 characters.');
  }
  return value;
}

const GROUPS_SQL = `
  SELECT g.group_id, g.parent_group_id, g.name, p.name AS parent_name,
         CASE WHEN acc.is_manager THEN g.invite_code END AS invite_code,
         acc.is_manager, acc.is_teacher,
         (SELECT gm.role FROM group_member gm
          WHERE gm.user_id = $1 AND gm.group_id IN (g.group_id, g.parent_group_id)
          ORDER BY CASE gm.role WHEN 'owner' THEN 1 WHEN 'teacher' THEN 2 ELSE 3 END LIMIT 1) AS my_role
  FROM student_group g
  LEFT JOIN student_group p ON p.group_id = g.parent_group_id
  CROSS JOIN LATERAL group_access(g.group_id, $1) acc
  WHERE acc.is_member
  ORDER BY COALESCE(g.parent_group_id, g.group_id), g.parent_group_id NULLS FIRST, g.name`;

async function insertGroup(client, parentId, name) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await client.query('SAVEPOINT new_group');
    try {
      const { rows } = await client.query(
        'INSERT INTO student_group (parent_group_id, name, invite_code) VALUES ($1, $2, $3) RETURNING *',
        [parentId, name, newCode()]
      );
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT new_group');
      if (error.constraint !== 'student_group_invite_code_key') {
        throw error;
      }
    }
  }
  throw new AppError('Could not create an invite code, try again.');
}

export function groupsService(db) {
  async function listGroups(userId) {
    const { rows } = await db.query(GROUPS_SQL, [userId]);
    return rows.map((row) => ({ ...row, is_owner: row.my_role === 'owner' }));
  }

  async function getGroup(userId, groupId) {
    const group = (await listGroups(userId)).find((row) => row.group_id === Number(groupId));
    if (!group) {
      throw new AppError('Group not found.');
    }
    return group;
  }

  return {
    listGroups,
    getGroup,

    async createGroup(userId, name) {
      const clean = cleanName(name);
      return guarded(() => db.withUser(userId, async (client) => {
        const group = await insertGroup(client, null, clean);
        await client.query(
          "INSERT INTO group_member (group_id, user_id, role) VALUES ($1, $2, 'owner')",
          [group.group_id, userId]
        );
        return group;
      }));
    },

    async createSubgroup(userId, parentId, name) {
      const clean = cleanName(name);
      return guarded(async () => {
        const parent = await getGroup(userId, parentId);
        if (!parent.is_manager) {
          throw new AppError('Only the owner or a teacher with owner status can add subgroups.');
        }
        if (parent.parent_group_id) {
          throw new AppError('A subgroup cannot have its own subgroups.');
        }
        return db.withUser(userId, (client) => insertGroup(client, parent.group_id, clean));
      });
    },

    async joinByCode(userId, code) {
      return guarded(async () => {
        const { rows } = await db.query(
          'SELECT * FROM student_group WHERE invite_code = $1',
          [String(code || '').trim().toUpperCase()]
        );
        const group = rows[0];
        if (!group) {
          throw new AppError('No group has this code.');
        }
        const visible = (await listGroups(userId)).some((row) => row.group_id === group.group_id);
        if (visible) {
          throw new AppError('You are already in this group.');
        }
        await db.query(
          "INSERT INTO group_member (group_id, user_id, role) VALUES ($1, $2, 'student')",
          [group.group_id, userId]
        );
        return group;
      });
    }
  };
}
