import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase, makeUser, inDays } from './helpers.js';

let env;
let owner;
let student;
let teacher;
let top;
let sub;

before(async () => {
  env = await createTestDatabase();
  owner = await makeUser(env.service, 'Owner');
  teacher = await makeUser(env.service, 'Teacher');
  student = await makeUser(env.service, 'Student');
  top = await env.service.createGroup(owner.user_id, 'Course');
  sub = await env.service.createSubgroup(owner.user_id, top.group_id, 'Databases');
  await env.service.joinByCode(student.user_id, top.invite_code);
});

after(() => env.drop());

test('creator becomes the owner and the code has 8 characters', async () => {
  const groups = await env.service.listGroups(owner.user_id);
  assert.equal(groups[0].my_role, 'owner');
  assert.equal(groups[0].invite_code.length, 8);
  assert.equal(groups.length, 2);
});

test('a member of the top group sees its subgroups, but not the code', async () => {
  const groups = await env.service.listGroups(student.user_id);
  assert.deepEqual(groups.map((group) => group.name), ['Course', 'Databases']);
  assert.equal(groups[0].invite_code, null);
  assert.equal(groups[0].my_role, 'student');
});

test('joining twice is refused', async () => {
  await assert.rejects(env.service.joinByCode(student.user_id, top.invite_code), /already/);
});

test('a wrong code is refused', async () => {
  await assert.rejects(env.service.joinByCode(student.user_id, 'ZZZZZZZZ'), /No group/);
});

test('a student cannot create a subgroup, a subgroup cannot have subgroups', async () => {
  await assert.rejects(env.service.createSubgroup(student.user_id, top.group_id, 'X'), /owner/);
  await assert.rejects(env.service.createSubgroup(owner.user_id, sub.group_id, 'X'), /subgroup/);
});

test('the same subgroup name twice is refused', async () => {
  await assert.rejects(env.service.createSubgroup(owner.user_id, top.group_id, 'Databases'), /already exists/);
});

test('owner adds a confirmed assignment, student adds an unconfirmed one', async () => {
  const first = await env.service.addAssignment(owner.user_id, {
    groupId: sub.group_id, title: 'Lab 1', description: '', deadline: inDays(3)
  });
  assert.equal(first.confirmed_by, owner.user_id);
  const second = await env.service.addAssignment(student.user_id, {
    groupId: sub.group_id, title: 'Quiz', description: 'bring a pen', deadline: inDays(1)
  });
  assert.equal(second.confirmed_by, null);
  assert.equal(second.description, 'bring a pen');
});

test('the list is sorted by deadline', async () => {
  const list = await env.service.listAssignments(student.user_id);
  assert.deepEqual(list.map((item) => item.title), ['Quiz', 'Lab 1']);
});

test('a past deadline and a duplicate title are refused', async () => {
  await assert.rejects(env.service.addAssignment(owner.user_id, {
    groupId: sub.group_id, title: 'Old', deadline: inDays(-1)
  }), /future/);
  await assert.rejects(env.service.addAssignment(owner.user_id, {
    groupId: sub.group_id, title: 'lab 1', deadline: inDays(5)
  }), /already exists/);
});

test('a stranger sees nothing and cannot add', async () => {
  const stranger = await makeUser(env.service, 'Stranger');
  assert.deepEqual(await env.service.listAssignments(stranger.user_id), []);
  await assert.rejects(env.service.addAssignment(stranger.user_id, {
    groupId: sub.group_id, title: 'Hack', deadline: inDays(2)
  }), /not found/);
});
