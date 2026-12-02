BEGIN;

CREATE FUNCTION pg_temp.attempt(label TEXT, uid INT, stmt TEXT, expected TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('app.user_id', uid::TEXT, true);
    BEGIN
        EXECUTE stmt;
        IF expected = 'ok' THEN
            RAISE NOTICE '% passed: allowed', label;
        ELSE
            RAISE NOTICE '% FAILED: the statement was not blocked', label;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE = expected THEN
            RAISE NOTICE '% passed: blocked (%)', label, SQLERRM;
        ELSE
            RAISE NOTICE '% FAILED: % %', label, SQLSTATE, SQLERRM;
        END IF;
    END;
END $$;

SELECT pg_temp.attempt('T1 duplicate title in a subgroup', 4,
    $$INSERT INTO assignment (group_id, title, deadline, created_by) VALUES (2, 'ASSIGNMENT 1', now() + interval '3 days', 4)$$, '23505');

SELECT pg_temp.attempt('T2 student changes a deadline of another student', 4,
    $$UPDATE assignment SET deadline = deadline + interval '5 days' WHERE title = 'Project proposal'$$, '42501');

SELECT pg_temp.attempt('T3 author changes own deadline', 3,
    $$UPDATE assignment SET deadline = deadline + interval '1 day' WHERE title = 'Project proposal'$$, 'ok');

SELECT pg_temp.attempt('T4 second owner in a group', 1,
    $$UPDATE group_member SET role = 'owner' WHERE group_id = 1 AND user_id = 3$$, '23505');

SELECT pg_temp.attempt('T5 subgroup inside a subgroup', 1,
    $$INSERT INTO student_group (parent_group_id, name, invite_code) VALUES (2, 'Labs', 'LB000001')$$, '23514');

SELECT pg_temp.attempt('T6 student with owner status', 1,
    $$UPDATE group_member SET owner_status = TRUE WHERE group_id = 1 AND user_id = 3$$, '23514');

SELECT pg_temp.attempt('T7 teacher confirms a student assignment', 2,
    $$UPDATE assignment SET confirmed_by = 2 WHERE title = 'Stack and queue lab'$$, 'ok');

SELECT pg_temp.attempt('T8 teacher changes a student deadline', 2,
    $$UPDATE assignment SET deadline = deadline + interval '1 day' WHERE title = 'Induction worksheet'$$, '42501');

SELECT pg_temp.attempt('T9 teacher with owner status changes a student deadline', 6,
    $$UPDATE assignment SET deadline = deadline + interval '1 day' WHERE title = 'Induction worksheet'$$, 'ok');

SELECT pg_temp.attempt('T10 owner deletes an assignment (soft delete)', 1,
    $$UPDATE assignment SET deleted_at = now() WHERE title = 'Induction worksheet'$$, 'ok');

SELECT pg_temp.attempt('T11 student confirms own assignment', 3,
    $$UPDATE assignment SET confirmed_by = 3 WHERE title = 'Project proposal'$$, '42501');

SELECT pg_temp.attempt('T12 student adds an already confirmed assignment', 4,
    $$INSERT INTO assignment (group_id, title, deadline, created_by, confirmed_by) VALUES (3, 'Fake confirmed', now() + interval '2 days', 4, 4)$$, '42501');

SELECT pg_temp.attempt('T13 group moved under its own subgroup', 1,
    $$UPDATE student_group SET parent_group_id = 2 WHERE group_id = 1$$, '23514');

DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT a.title, v.field, v.changed_by, v.old_value, v.new_value
             FROM assignment_revision v JOIN assignment a USING (assignment_id)
             WHERE a.title IN ('Project proposal', 'Induction worksheet', 'Stack and queue lab')
             ORDER BY v.revision_id DESC LIMIT 6 LOOP
        RAISE NOTICE 'history: % | % | user % | % -> %', r.title, r.field, r.changed_by, r.old_value, r.new_value;
    END LOOP;
END $$;

DO $$
BEGIN
    DELETE FROM student_group WHERE group_id = 1;
    RAISE NOTICE 'T14 after deleting the top group: % groups, % assignments left',
        (SELECT COUNT(*) FROM student_group), (SELECT COUNT(*) FROM assignment);
END $$;

ROLLBACK;
