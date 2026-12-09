import express from 'express';
import { AppError, translateError } from '../errors.js';
import { formatDate, parseDeadline, timeLeft, toInputValue } from '../time.js';
import { describeRevision } from '../history.js';
import { groupPath, status } from '../bot/format.js';

const HOUR = 3600000;

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Tashkent', weekday: 'short', day: 'numeric', month: 'short'
});
const shortFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: 'numeric', month: 'short' });

function numberOrNull(value) {
  return /^\d+$/.test(String(value || '')) ? Number(value) : null;
}

function safeHash(value, fallback) {
  const text = String(value || '');
  return /^#\/[\w/]*$/.test(text) ? text : fallback;
}

function urgency(deadline, now) {
  const left = deadline.getTime() - now.getTime();
  if (left <= 0) {
    return 'over';
  }
  if (left < 24 * HOUR) {
    return 'day';
  }
  return left < 72 * HOUR ? 'soon' : 'later';
}

function progress(item, now) {
  const start = new Date(item.created_at).getTime();
  const total = item.deadline.getTime() - start;
  const part = total > 0 ? (now.getTime() - start) / total : 1;
  return Math.round(Math.min(1, Math.max(0, part)) * 1000) / 10;
}

function dayKey(date) {
  return formatDate(date).slice(0, 10);
}

function dayLabel(date, now) {
  const key = dayKey(date);
  if (key === dayKey(now)) {
    return 'Today';
  }
  if (key === dayKey(new Date(now.getTime() + 24 * HOUR))) {
    return 'Tomorrow';
  }
  return dayFormat.format(date).replace(',', '');
}

function shortLeft(deadline, now) {
  return timeLeft(deadline, now).replace(/ (left|overdue)$/, '');
}

function buildModel(data, now) {
  const groups = data.groups.map((group) => ({ ...group, label: group.parent_name ? `${group.parent_name} / ${group.name}` : group.name }));
  const ids = new Set(groups.map((group) => group.group_id));
  const tree = groups
    .filter((group) => !group.parent_group_id || !ids.has(group.parent_group_id))
    .map((group) => ({ group, children: groups.filter((child) => child.parent_group_id === group.group_id) }));

  const historyById = new Map();
  for (const row of data.history) {
    if (!historyById.has(row.assignment_id)) {
      historyById.set(row.assignment_id, []);
    }
    historyById.get(row.assignment_id).push(row);
  }

  const items = data.assignments.map((item) => {
    const u = urgency(item.deadline, now);
    const left = shortLeft(item.deadline, now);
    return {
      ...item,
      path: groupPath(item),
      parent_id: groups.find((group) => group.group_id === item.group_id)?.parent_group_id || '',
      u,
      left,
      word: u === 'over' ? 'late' : 'left',
      leftText: u === 'over' ? `${left} late` : left,
      when: u === 'over' ? shortFormat.format(item.deadline) : formatDate(item.deadline).slice(11),
      day: dayKey(item.deadline),
      progress: progress(item, now),
      history: historyById.get(item.assignment_id) || []
    };
  });

  const upcoming = items.filter((item) => item.u !== 'over');
  const overdue = items.filter((item) => item.u === 'over').reverse();
  const days = [];
  for (const item of upcoming) {
    const last = days[days.length - 1];
    if (last && last.key === item.day) {
      last.items.push(item);
    } else {
      days.push({ key: item.day, label: dayLabel(item.deadline, now), date: dayFormat.format(item.deadline).replace(',', ''), items: [item] });
    }
  }

  const membersByGroup = new Map();
  for (const row of data.members) {
    if (!membersByGroup.has(row.group_id)) {
      membersByGroup.set(row.group_id, []);
    }
    membersByGroup.get(row.group_id).push(row);
  }
  for (const group of groups) {
    group.members = membersByGroup.get(group.parent_group_id || group.group_id) || [];
    group.children = groups.filter((child) => child.parent_group_id === group.group_id);
    group.count = items.filter((item) => item.u !== 'over' && (item.group_id === group.group_id || item.parent_id === group.group_id)).length;
  }

  const within = (hours) => upcoming.filter((item) => item.deadline.getTime() - now.getTime() < hours * HOUR).length;
  const summary = { over: overdue.length, day: within(24), week: within(24 * 7) };

  return { groups, tree, items, upcoming, overdue, days, summary, nowClock: formatDate(now).slice(11) };
}

export function makeBoard({ service, readonly, base, signIn }) {
  const router = express.Router();
  const helpers = { formatDate, toInputValue, status, describeRevision };

  router.use((req, res, next) => {
    if (readonly && req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(403).send('This page is read only.');
    }
    next();
  });

  async function render(req, res, notes) {
    const data = await service.board(req.uid);
    if (!data.user) {
      return signIn(res);
    }
    const now = new Date();
    res.set('Cache-Control', 'no-store');
    res.render('board', {
      title: 'Deadlines', base, readonly, user: data.user, now, helpers, ...buildModel(data, now),
      msg: notes.msg || '', err: notes.err || ''
    });
  }

  router.get('/', (req, res) => render(req, res, { msg: req.query.msg, err: req.query.err }));

  function action(handler, fallback = '#/') {
    return async (req, res) => {
      req.body = req.body || {};
      const back = safeHash(req.body.back, fallback);
      let hash = back;
      let notes;
      try {
        const result = await handler(req);
        hash = result.hash || back;
        notes = { msg: result.msg };
      } catch (error) {
        const known = translateError(error);
        if (!(known instanceof AppError)) {
          throw error;
        }
        notes = { err: known.message };
      }
      if (req.get('x-board')) {
        res.set('X-Hash', hash);
        return render(req, res, notes);
      }
      const [key, text] = notes.err ? ['err', notes.err] : ['msg', notes.msg];
      res.redirect(`${base}?${key}=${encodeURIComponent(text)}${hash}`);
    };
  }

  function requireDeadline(text) {
    const deadline = parseDeadline(text);
    if (!deadline) {
      throw new AppError('The date is not valid.');
    }
    return deadline;
  }

  router.post('/a', action(async (req) => {
    const assignment = await service.addAssignment(req.uid, {
      groupId: numberOrNull(req.body.group),
      title: req.body.title,
      description: req.body.description,
      deadline: requireDeadline(req.body.deadline)
    });
    return {
      hash: `#/a/${assignment.assignment_id}`,
      msg: assignment.confirmed_by ? 'Added.' : 'Added. A teacher still has to confirm it.'
    };
  }));

  router.post('/a/:id/edit', action(async (req) => {
    const id = numberOrNull(req.params.id);
    const current = await service.getAssignment(req.uid, id);
    const changes = { title: req.body.title, description: req.body.description };
    const deadline = requireDeadline(req.body.deadline);
    if (formatDate(deadline) !== formatDate(current.deadline)) {
      changes.deadline = deadline;
    }
    await service.editAssignment(req.uid, id, changes);
    return { hash: `#/a/${id}`, msg: 'Saved.' };
  }));

  router.post('/a/:id/delete', action(async (req) => {
    await service.deleteAssignment(req.uid, numberOrNull(req.params.id));
    return { hash: '#/', msg: 'Deleted.' };
  }));

  router.post('/a/:id/confirm', action(async (req) => {
    const id = numberOrNull(req.params.id);
    await service.confirmAssignment(req.uid, id);
    return { hash: `#/a/${id}`, msg: 'Confirmed.' };
  }));

  router.post('/groups', action(async (req) => {
    const group = await service.createGroup(req.uid, req.body.name);
    return { hash: `#/g/${group.group_id}`, msg: 'Group created.' };
  }, '#/groups'));

  router.post('/groups/join', action(async (req) => {
    const group = await service.joinByCode(req.uid, req.body.code);
    return { hash: `#/g/${group.group_id}`, msg: 'You joined the group.' };
  }, '#/groups'));

  router.post('/groups/:id/sub', action(async (req) => {
    await service.createSubgroup(req.uid, numberOrNull(req.params.id), req.body.name);
    return { hash: `#/g/${numberOrNull(req.params.id)}`, msg: 'Subgroup created.' };
  }, '#/groups'));

  router.post('/groups/:id/role', action(async (req) => {
    const member = await service.setRole(req.uid, numberOrNull(req.params.id), numberOrNull(req.body.user), req.body.role);
    return { msg: `${member.full_name} is now a ${member.role}.` };
  }, '#/groups'));

  router.post('/groups/:id/owner', action(async (req) => {
    const enabled = req.body.enabled === 'on';
    const member = await service.setOwnerStatus(req.uid, numberOrNull(req.params.id), numberOrNull(req.body.user), enabled);
    return { msg: `${member.full_name} ${enabled ? 'has' : 'no longer has'} owner status.` };
  }, '#/groups'));

  router.post('/groups/:id/delete', action(async (req) => {
    await service.deleteGroup(req.uid, numberOrNull(req.params.id));
    return { hash: '#/groups', msg: 'Group deleted.' };
  }, '#/groups'));

  return router;
}
