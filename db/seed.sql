INSERT INTO app_user (telegram_id, full_name, username, quiet_from, quiet_to) VALUES
    (100001, 'Owner Ali',      'ali_owner',  '23:00', '07:00'),
    (100002, 'Teacher Bilal',  'bilal_t',    NULL,    NULL),
    (100003, 'Student Dina',   'dina',       NULL,    NULL),
    (100004, 'Student Eldor',  'eldor',      NULL,    NULL),
    (100005, 'Student Farida', 'farida',     NULL,    NULL),
    (100006, 'Teacher Sevara', 'sevara_t',   NULL,    NULL);

INSERT INTO student_group (name, invite_code) VALUES ('CAU 3rd course', 'K7Q2M9XD');
INSERT INTO student_group (parent_group_id, name, invite_code) VALUES
    (1, 'Database Systems',  'DB3A7F21'),
    (1, 'Data Structures',   'DS8C4E90'),
    (1, 'Discrete Maths',    'DM5B1A66');

INSERT INTO group_member (group_id, user_id, role, owner_status) VALUES
    (1, 1, 'owner', FALSE), (1, 2, 'teacher', FALSE), (1, 6, 'teacher', TRUE),
    (1, 3, 'student', FALSE), (1, 4, 'student', FALSE), (1, 5, 'student', FALSE);

BEGIN;
SET LOCAL app.user_id = 2;
INSERT INTO assignment (group_id, title, deadline, created_by, confirmed_by, created_at) VALUES
    (2, 'Assignment 1',        now() - interval '15 days', 2, 2, now() - interval '30 days'),
    (2, 'Lab 11-12 report',    now() + interval '1 day',   2, 2, now() - interval '5 days'),
    (3, 'Linked list homework', now() + interval '3 days', 2, 2, now() - interval '4 days'),
    (4, 'Problem set 4',       now() + interval '2 days',  2, 2, now() - interval '3 days'),
    (2, 'Midterm review quiz', now() + interval '20 days', 2, 2, now() - interval '1 day');
COMMIT;

BEGIN;
SET LOCAL app.user_id = 3;
INSERT INTO assignment (group_id, title, deadline, created_by, created_at) VALUES
    (2, 'Project proposal', now() + interval '6 hours', 3, now() - interval '9 days');
COMMIT;

BEGIN;
SET LOCAL app.user_id = 4;
INSERT INTO assignment (group_id, title, deadline, created_by, created_at) VALUES
    (3, 'Stack and queue lab', now() + interval '9 days', 4, now() - interval '2 days');
COMMIT;

BEGIN;
SET LOCAL app.user_id = 5;
INSERT INTO assignment (group_id, title, deadline, created_by, created_at) VALUES
    (4, 'Induction worksheet', now() + interval '12 days', 5, now() - interval '1 day');
COMMIT;

BEGIN;
SET LOCAL app.user_id = 2;
UPDATE assignment SET deadline = deadline + interval '2 days' WHERE title = 'Lab 11-12 report';
UPDATE assignment SET deadline = deadline + interval '1 day'  WHERE title = 'Lab 11-12 report';
COMMIT;

INSERT INTO reminder_rule (user_id, assignment_id, minutes_before) VALUES
    (3, NULL, 1440),
    (3, NULL, 180),
    (4, NULL, 60),
    (5, 6,    720);
