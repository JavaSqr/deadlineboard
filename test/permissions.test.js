import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase, makeUser, inDays } from './helpers.js';

let env;
let service;
let owner;
let teacher;
let boss;
let author;
let other;
let top;
let sub;
let homework;

before(async () => {
  env = await createTestDatabase();
  service = env.service;
  [owner, teacher, boss, author, other] = [];
  owner = await makeUser(service, 'Owner');
  teacher = await makeUser(service, 'Teacher');
  boss = await makeUser(service, 'Boss');
  author = await makeUser(service, 'Author');
  other = await makeUser(service, 'Other');
  top = await service.createGroup(owner.user_id, 'Course');
  sub = await service.createSubgroup(owner.user_id, top.group_id, 'Maths');
  for (const user of [teacher, boss, author, other]) {
    await service.joinByCode(user.user_id, top.invite_code);
  }
  await service.setRole(owner.user_id, top.group_id, teacher.user_id, 'teacher');
  await service.setRole(owner.user_id, top.group_id, boss.user_id, 'teacher');
  await service.setOwnerStatus(owner.user_id, top.group_id, boss.user_id, true);
  homework = await service.addAssignment(author.user_id, {
    groupId: sub.group_id, title: 'Homework', description: 'page 10', deadline: inDays(5)
  });
});

after(() => env.drop());

test('only the owner manages roles and owner status', async () => {
  await assert.rejects(service.setRole(boss.user_id, top.group_id, author.user_id, 'teacher'), /Only the owner/);
  await assert.rejects(service.setOwnerStatus(boss.user_id, top.group_id, teacher.user_id, true), /Only the owner/);
  await assert.rejects(service.deleteGroup(boss.user_id, top.group_id), /Only the owner/);
  await assert.rejects(service.setOwnerStatus(owner.user_id, top.group_id, author.user_id, true), /Only a teacher/);
  await assert.rejects(service.setRole(owner.user_id, top.group_id, owner.user_id, 'student'), /owner cannot/);
});

test('the member list shows roles and owner status', async () => {
  const members = await service.listMembers(other.user_id, top.group_id);
  assert.deepEqual(members.map((member) => `${member.full_name}:${member.role}:${member.owner_status}`), [
    'Owner:owner:false', 'Boss:teacher:true', 'Teacher:teacher:false', 'Author:student:false', 'Other:student:false'
  ]);
});

test('a student who is not the author cannot edit, delete or confirm', async () => {
  await assert.rejects(service.editAssignment(other.user_id, homework.assignment_id, { title: 'X' }), /Only the author/);
  await assert.rejects(service.deleteAssignment(other.user_id, homework.assignment_id), /Only the author/);
  await assert.rejects(service.confirmAssignment(other.user_id, homework.assignment_id), /Only a teacher/);
});

test('a plain teacher cannot edit but can confirm', async () => {
  await assert.rejects(service.editAssignment(teacher.user_id, homework.assignment_id, { title: 'X' }), /Only the author/);
  const confirmed = await service.confirmAssignment(teacher.user_id, homework.assignment_id);
  assert.equal(confirmed.confirmed_name, 'Teacher');
  await assert.rejects(service.confirmAssignment(boss.user_id, homework.assignment_id), /already confirmed/);
});

test('the author edits, teacher with owner status edits, history records both', async () => {
  await service.editAssignment(author.user_id, homework.assignment_id, { deadline: inDays(6), description: 'page 12' });
  await service.editAssignment(boss.user_id, homework.assignment_id, { title: 'Homework 1' });
  const history = await service.assignmentHistory(other.user_id, homework.assignment_id);
  assert.deepEqual(history.map((row) => `${row.field}:${row.full_name}`), [
    'created:Author', 'confirmed:Teacher', 'description:Author', 'deadline:Author', 'title:Boss'
  ]);
  assert.equal(history[1].confirmed_name, 'Teacher');
});

test('the database itself refuses a student who confirms their own assignment', async () => {
  const mine = await service.addAssignment(author.user_id, {
    groupId: sub.group_id, title: 'Own work', deadline: inDays(4)
  });
  await assert.rejects(
    env.db.withUser(author.user_id, (client) => client.query(
      'UPDATE assignment SET confirmed_by = $1 WHERE assignment_id = $2', [author.user_id, mine.assignment_id]
    )),
    (error) => error.code === '42501'
  );
  await assert.rejects(
    env.db.withUser(author.user_id, (client) => client.query(
      `INSERT INTO assignment (group_id, title, deadline, created_by, confirmed_by)
       VALUES ($1, 'Fake', now() + interval '1 day', $2, $2)`, [sub.group_id, author.user_id]
    )),
    (error) => error.code === '42501'
  );
});

test('the owner deletes, the assignment disappears and the title is free again', async () => {
  await service.deleteAssignment(owner.user_id, homework.assignment_id);
  await assert.rejects(service.getAssignment(author.user_id, homework.assignment_id), /not found/);
  const again = await service.addAssignment(author.user_id, {
    groupId: sub.group_id, title: 'Homework 1', deadline: inDays(7)
  });
  assert.ok(again.assignment_id > homework.assignment_id);
});

test('turning a teacher into a student removes owner status', async () => {
  await service.setRole(owner.user_id, top.group_id, boss.user_id, 'student');
  const members = await service.listMembers(owner.user_id, top.group_id);
  assert.equal(members.find((member) => member.full_name === 'Boss').owner_status, false);
});

test('deleting the top group removes its subgroups and assignments', async () => {
  await service.deleteGroup(owner.user_id, top.group_id);
  assert.deepEqual(await service.listGroups(owner.user_id), []);
  const { rows } = await env.db.query('SELECT COUNT(*) AS n FROM assignment');
  assert.equal(rows[0].n, 0);
});
