import express from 'express';
import { AppError, translateError } from '../errors.js';
import { formatDate, parseDeadline, timeLeft, toInputValue } from '../time.js';
import { describeRevision } from '../history.js';
import { groupPath, status } from '../bot/format.js';

function safeBack(value, fallback) {
  const text = String(value || '');
  return text.startsWith('/') && !text.startsWith('//') && !text.includes('\\') ? text : fallback;
}

function withParam(path, key, value) {
  return `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
}

function numberOrNull(value) {
  return /^\d+$/.test(String(value || '')) ? Number(value) : null;
}

const HOUR = 3600000;

function urgency(deadline, now) {
  const left = deadline.getTime() - now.getTime();
  if (left <= 0) {
    return 'over';
  }
  if (left < 24 * HOUR) {
    return 'today';
  }
  return left < 72 * HOUR ? 'soon' : 'later';
}

function progress(item, now) {
  const start = new Date(item.created_at).getTime();
  const total = item.deadline.getTime() - start;
  const part = total > 0 ? (now.getTime() - start) / total : 1;
  return Math.round(Math.min(1, Math.max(0, part)) * 100);
}

function countdown(deadline, now) {
  const [, time, word] = timeLeft(deadline, now).match(/^(.*) (left|overdue)$/);
  return { time, word };
}

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
}

export function makePages({ service, readonly, base }) {
  const router = express.Router();

  router.use((req, res, next) => {
    if (readonly && req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(403).send('This page is read only.');
    }
    res.locals.base = base;
    res.locals.readonly = readonly;
    res.locals.user = req.user;
    res.locals.msg = req.query.msg || '';
    res.locals.err = req.query.err || '';
    res.locals.page = req.path;
    res.locals.helpers = { formatDate, timeLeft, toInputValue, groupPath, status, describeRevision, urgency, progress, countdown, initials };
    next();
  });

  function action(handler, fallback = '/') {
    return async (req, res) => {
      req.body = req.body || {};
      const back = safeBack(req.body.back, fallback);
      try {
        const result = await handler(req);
        res.redirect(base + withParam(result.to || back, 'msg', result.msg));
      } catch (error) {
        const known = translateError(error);
        if (!(known instanceof AppError)) {
          throw error;
        }
        res.redirect(base + withParam(back, 'err', known.message));
      }
    };
  }

  function requireDeadline(text) {
    const deadline = parseDeadline(text);
    if (!deadline) {
      throw new AppError('The date is not valid.');
    }
    return deadline;
  }

  router.get('/', async (req, res) => {
    const uid = req.user.user_id;
    const groupId = numberOrNull(req.query.g);
    const [groups, items] = await Promise.all([service.listGroups(uid), service.listAssignments(uid, groupId)]);
    const now = new Date();
    const upcoming = items.filter((item) => item.deadline > now);
    const overdue = items.filter((item) => item.deadline <= now).reverse();
    const within = (hours) => upcoming.filter((item) => item.deadline.getTime() - now.getTime() < hours * HOUR).length;
    res.render('index', {
      title: 'Deadlines',
      groups,
      groupId,
      now,
      upcoming,
      overdue: overdue.slice(0, 10),
      stats: { overdue: overdue.length, day: within(24), week: within(24 * 7) }
    });
  });

  router.get('/a/:id', async (req, res) => {
    const uid = req.user.user_id;
    const id = numberOrNull(req.params.id);
    const assignment = await service.getAssignment(uid, id);
    const history = await service.assignmentHistory(uid, id);
    res.render('assignment', { title: assignment.title, assignment, history, now: new Date() });
  });

  router.post('/a', action(async (req) => {
    const assignment = await service.addAssignment(req.user.user_id, {
      groupId: numberOrNull(req.body.group),
      title: req.body.title,
      description: req.body.description,
      deadline: requireDeadline(req.body.deadline)
    });
    return { to: `/a/${assignment.assignment_id}`, msg: assignment.confirmed_by ? 'Added.' : 'Added. A teacher still has to confirm it.' };
  }));

  router.post('/a/:id/edit', action(async (req) => {
    const id = numberOrNull(req.params.id);
    const current = await service.getAssignment(req.user.user_id, id);
    const changes = { title: req.body.title, description: req.body.description };
    const deadline = requireDeadline(req.body.deadline);
    if (formatDate(deadline) !== formatDate(current.deadline)) {
      changes.deadline = deadline;
    }
    await service.editAssignment(req.user.user_id, id, changes);
    return { to: `/a/${id}`, msg: 'Saved.' };
  }, '/'));

  router.post('/a/:id/delete', action(async (req) => {
    await service.deleteAssignment(req.user.user_id, numberOrNull(req.params.id));
    return { to: '/', msg: 'Deleted.' };
  }));

  router.post('/a/:id/confirm', action(async (req) => {
    const id = numberOrNull(req.params.id);
    await service.confirmAssignment(req.user.user_id, id);
    return { to: `/a/${id}`, msg: 'Confirmed.' };
  }));

  router.get('/groups', async (req, res) => {
    const groups = await service.listGroups(req.user.user_id);
    res.render('groups', { title: 'Groups', groups });
  });

  router.post('/groups', action(async (req) => {
    await service.createGroup(req.user.user_id, req.body.name);
    return { to: '/groups', msg: 'Group created.' };
  }, '/groups'));

  router.post('/groups/join', action(async (req) => {
    await service.joinByCode(req.user.user_id, req.body.code);
    return { to: '/groups', msg: 'You joined the group.' };
  }, '/groups'));

  router.get('/groups/:id', async (req, res) => {
    const uid = req.user.user_id;
    const id = numberOrNull(req.params.id);
    const group = await service.getGroup(uid, id);
    const members = await service.listMembers(uid, id);
    res.render('group', { title: group.name, group, members });
  });

  router.post('/groups/:id/sub', action(async (req) => {
    await service.createSubgroup(req.user.user_id, numberOrNull(req.params.id), req.body.name);
    return { to: `/groups/${req.params.id}`, msg: 'Subgroup created.' };
  }, '/groups'));

  router.post('/groups/:id/role', action(async (req) => {
    const member = await service.setRole(req.user.user_id, numberOrNull(req.params.id), numberOrNull(req.body.user), req.body.role);
    return { to: `/groups/${req.params.id}`, msg: `${member.full_name} is now a ${member.role}.` };
  }, '/groups'));

  router.post('/groups/:id/owner', action(async (req) => {
    const enabled = req.body.enabled === 'on';
    const member = await service.setOwnerStatus(req.user.user_id, numberOrNull(req.params.id), numberOrNull(req.body.user), enabled);
    return { to: `/groups/${req.params.id}`, msg: `${member.full_name} ${enabled ? 'has' : 'no longer has'} owner status.` };
  }, '/groups'));

  router.post('/groups/:id/delete', action(async (req) => {
    await service.deleteGroup(req.user.user_id, numberOrNull(req.params.id));
    return { to: '/groups', msg: 'Group deleted.' };
  }, '/groups'));

  return router;
}
