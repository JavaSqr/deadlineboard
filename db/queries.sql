SELECT g.name AS subgroup, a.title,
       to_char(a.deadline AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD HH24:MI') AS deadline_local,
       date_trunc('minute', a.deadline - now()) AS time_left
FROM group_member gm
JOIN student_group g ON g.group_id = gm.group_id OR g.parent_group_id = gm.group_id
JOIN assignment a ON a.group_id = g.group_id
WHERE gm.user_id = 3 AND a.deleted_at IS NULL AND a.deadline > now()
ORDER BY a.deadline;

SELECT r.user_id, r.minutes_before, a.title, date_trunc('minute', a.deadline - now()) AS time_left
FROM reminder_rule r
JOIN group_member gm ON gm.user_id = r.user_id
JOIN student_group g ON g.group_id = gm.group_id OR g.parent_group_id = gm.group_id
JOIN assignment a ON a.group_id = g.group_id AND (r.assignment_id IS NULL OR r.assignment_id = a.assignment_id)
WHERE a.deleted_at IS NULL AND a.deadline > now()
  AND a.deadline - r.minutes_before * interval '1 minute' <= now()
  AND NOT EXISTS (SELECT 1 FROM reminder_log l
                  WHERE l.rule_id = r.rule_id AND l.assignment_id = a.assignment_id AND l.for_deadline = a.deadline)
ORDER BY r.user_id, a.deadline;

SELECT to_char(v.changed_at AT TIME ZONE 'Asia/Tashkent', 'HH24:MI') AS at, u.full_name, u.telegram_id,
       v.field, v.old_value, v.new_value
FROM assignment_revision v
JOIN app_user u ON u.user_id = v.changed_by
WHERE v.assignment_id = (SELECT assignment_id FROM assignment WHERE title = 'Lab 11-12 report')
ORDER BY v.revision_id;

SELECT a.title, COUNT(*) AS deadline_changes
FROM assignment a
JOIN assignment_revision v ON v.assignment_id = a.assignment_id AND v.field = 'deadline'
GROUP BY a.assignment_id, a.title
HAVING COUNT(*) >= 2;

SELECT a.title, u.full_name AS added_by
FROM assignment a
JOIN app_user u ON u.user_id = a.created_by
WHERE a.confirmed_by IS NULL AND a.deleted_at IS NULL
ORDER BY a.deadline;

SELECT g.name, COUNT(a.assignment_id) AS active_assignments
FROM student_group g
LEFT JOIN assignment a ON a.group_id = g.group_id AND a.deleted_at IS NULL
WHERE g.parent_group_id = 1
GROUP BY g.name
ORDER BY g.name;
