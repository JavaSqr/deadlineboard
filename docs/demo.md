# Demo scenario

About 8 minutes. Sample data is loaded (`npm run db:reset`). Users: Ali (owner), Bilal (teacher), Sevara (teacher with owner status), Dina, Eldor, Farida (students).

## 1. Idea (1 min)

One place for the deadlines of a course. Bot for fast use and reminders, website for the full view, Web App for a quick look inside Telegram. One database.

## 2. Bot (3 min)

1. `/groups`: group "CAU 3rd course" with subgroups Database Systems, Data Structures, Discrete Maths.
2. As a student: `/add 2 | Lab 13 | 2026-12-20 18:00 | Part A and B`. The bot says a teacher still has to confirm it.
3. As a teacher: `/confirm <id>`.
4. `/list`: assignments sorted by time left.
5. `/edit <id> deadline 2026-12-22 18:00`, then `/history <id>`: who changed what and when.
6. As a student: try `/delete` on a teacher's assignment. The bot refuses.
7. `/remind 1d`, `/remind 3h`, `/quiet 23:00 07:00`. Show a reminder message arriving.
8. As the owner: `/members 1`, `/role 1 <user_id> teacher`, `/owner 1 <user_id> on`.

## 3. Website (1 min)

Open the landing page first. Send `/login`, open the link. Show the board: the list, one assignment with its history, add and edit forms, groups and members page. Show that the owner sees the invite code and the delete button, a student does not.

## 4. Web App (30 s)

Send `/app`. The same board, no forms. A POST to `/app/...` gives 403.

## 5. Database in pgAdmin (2 min)

Run in Query Tool:

- Q1: assignments of one student with time left
- Q2: reminders that are due now
- Q3: full history of "Lab 11-12 report"
- Q4: assignments whose deadline was changed at least twice
- Q5: assignments waiting for confirmation
- Q6: number of active assignments per subgroup
- `db/tests.sql`: 14 tests, all PASS (self-confirmation by a student is blocked in the database, not only in the code)

## Questions to expect

- Why soft delete? To keep the history and allow restore.
- Where are permissions checked? In the service and again in database triggers.
- What happens when a deadline moves? The reminders are sent again for the new deadline.
- Why is the Web App read only? Telegram data is checked with the bot token, but editing stays on the website with a signed login link.
