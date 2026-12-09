CREATE TABLE app_user (
    user_id      SERIAL       PRIMARY KEY,
    telegram_id  BIGINT       NOT NULL UNIQUE,
    full_name    VARCHAR(100) NOT NULL,
    username     VARCHAR(64),
    quiet_from   TIME,
    quiet_to     TIME,
    time_zone    VARCHAR(64)  NOT NULL DEFAULT 'Asia/Tashkent',
    zone_auto    BOOLEAN      NOT NULL DEFAULT TRUE,
    CHECK ((quiet_from IS NULL) = (quiet_to IS NULL))
);

CREATE TABLE student_group (
    group_id         SERIAL       PRIMARY KEY,
    parent_group_id  INT          REFERENCES student_group (group_id) ON DELETE CASCADE,
    name             VARCHAR(100) NOT NULL,
    invite_code      CHAR(8)      NOT NULL UNIQUE,
    UNIQUE NULLS NOT DISTINCT (parent_group_id, name),
    CHECK (parent_group_id <> group_id)
);

CREATE FUNCTION no_nested_subgroup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.parent_group_id IS NOT NULL
       AND (EXISTS (SELECT 1 FROM student_group WHERE group_id = NEW.parent_group_id AND parent_group_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM student_group WHERE parent_group_id = NEW.group_id)) THEN
        RAISE EXCEPTION 'a subgroup cannot have its own subgroups' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_no_nested_subgroup BEFORE INSERT OR UPDATE OF parent_group_id ON student_group
    FOR EACH ROW EXECUTE FUNCTION no_nested_subgroup();

CREATE TABLE group_member (
    group_id      INT         NOT NULL REFERENCES student_group (group_id) ON DELETE CASCADE,
    user_id       INT         NOT NULL REFERENCES app_user (user_id)       ON DELETE CASCADE,
    role          VARCHAR(10) NOT NULL CHECK (role IN ('owner', 'teacher', 'student')),
    owner_status  BOOLEAN     NOT NULL DEFAULT FALSE,
    joined_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, user_id),
    CHECK (role = 'teacher' OR NOT owner_status)
);
CREATE UNIQUE INDEX one_owner_per_group ON group_member (group_id) WHERE role = 'owner';

CREATE TABLE assignment (
    assignment_id  SERIAL       PRIMARY KEY,
    group_id       INT          NOT NULL REFERENCES student_group (group_id) ON DELETE CASCADE,
    title          VARCHAR(150) NOT NULL,
    description    TEXT,
    deadline       TIMESTAMPTZ  NOT NULL,
    created_by     INT          NOT NULL REFERENCES app_user (user_id),
    confirmed_by   INT          REFERENCES app_user (user_id),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    deleted_at     TIMESTAMPTZ,
    CHECK (deadline > created_at)
);
CREATE UNIQUE INDEX uq_active_assignment ON assignment (group_id, lower(title)) WHERE deleted_at IS NULL;
CREATE INDEX idx_assignment_deadline ON assignment (deadline) WHERE deleted_at IS NULL;

CREATE TABLE assignment_revision (
    revision_id    SERIAL      PRIMARY KEY,
    assignment_id  INT         NOT NULL REFERENCES assignment (assignment_id) ON DELETE CASCADE,
    changed_by     INT         NOT NULL REFERENCES app_user (user_id),
    changed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    field          VARCHAR(12) NOT NULL CHECK (field IN ('created', 'title', 'description', 'deadline', 'deleted', 'confirmed')),
    old_value      TEXT,
    new_value      TEXT
);
CREATE INDEX idx_revision_assignment ON assignment_revision (assignment_id, changed_at);

CREATE TABLE reminder_rule (
    rule_id         SERIAL  PRIMARY KEY,
    user_id         INT     NOT NULL REFERENCES app_user (user_id) ON DELETE CASCADE,
    assignment_id   INT     REFERENCES assignment (assignment_id) ON DELETE CASCADE,
    minutes_before  INT     NOT NULL CHECK (minutes_before > 0),
    UNIQUE NULLS NOT DISTINCT (user_id, assignment_id, minutes_before)
);

CREATE TABLE reminder_log (
    rule_id        INT         NOT NULL REFERENCES reminder_rule (rule_id)       ON DELETE CASCADE,
    assignment_id  INT         NOT NULL REFERENCES assignment (assignment_id)    ON DELETE CASCADE,
    for_deadline   TIMESTAMPTZ NOT NULL,
    sent_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (rule_id, assignment_id, for_deadline)
);

CREATE FUNCTION current_app_user() RETURNS INT
LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::INT $$;

CREATE FUNCTION group_access(p_group INT, p_user INT,
                             OUT is_member BOOLEAN, OUT is_manager BOOLEAN, OUT is_teacher BOOLEAN)
LANGUAGE sql STABLE AS $$
    SELECT COUNT(gm.user_id) > 0,
           COALESCE(bool_or(gm.role = 'owner' OR gm.owner_status), FALSE),
           COALESCE(bool_or(gm.role = 'teacher'), FALSE)
    FROM student_group g
    JOIN group_member gm ON gm.user_id = p_user AND gm.group_id IN (g.group_id, g.parent_group_id)
    WHERE g.group_id = p_group
$$;

CREATE FUNCTION assignment_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    uid INT := current_app_user();
    acc RECORD;
BEGIN
    IF uid IS NULL THEN
        RAISE EXCEPTION 'app.user_id is not set';
    END IF;
    SELECT * INTO acc FROM group_access(NEW.group_id, uid);
    IF NEW.created_by <> uid OR NOT acc.is_member THEN
        RAISE EXCEPTION 'user % may not add assignments to group %', uid, NEW.group_id USING ERRCODE = '42501';
    END IF;
    IF NEW.confirmed_by IS NOT NULL AND NOT ((acc.is_manager OR acc.is_teacher) AND NEW.confirmed_by = uid) THEN
        RAISE EXCEPTION 'user % may not confirm assignments', uid USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_assignment_insert_guard BEFORE INSERT ON assignment
    FOR EACH ROW EXECUTE FUNCTION assignment_insert_guard();

CREATE FUNCTION assignment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    uid INT := current_app_user();
    acc RECORD;
BEGIN
    IF uid IS NULL THEN
        RAISE EXCEPTION 'app.user_id is not set';
    END IF;
    SELECT * INTO acc FROM group_access(OLD.group_id, uid);
    IF NEW.confirmed_by IS DISTINCT FROM OLD.confirmed_by
       AND NOT ((acc.is_manager OR acc.is_teacher) AND (NEW.confirmed_by IS NULL OR NEW.confirmed_by = uid)) THEN
        RAISE EXCEPTION 'user % may not confirm assignment %', uid, OLD.assignment_id USING ERRCODE = '42501';
    END IF;
    IF uid = OLD.created_by OR acc.is_manager THEN
        RETURN NEW;
    END IF;
    IF acc.is_teacher AND (NEW.group_id, NEW.title, NEW.description, NEW.deadline, NEW.deleted_at)
                          IS NOT DISTINCT FROM (OLD.group_id, OLD.title, OLD.description, OLD.deadline, OLD.deleted_at) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'user % may not change assignment %', uid, OLD.assignment_id USING ERRCODE = '42501';
END $$;
CREATE TRIGGER trg_assignment_guard BEFORE UPDATE ON assignment
    FOR EACH ROW EXECUTE FUNCTION assignment_guard();

CREATE FUNCTION assignment_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    uid INT := COALESCE(current_app_user(), NEW.created_by);
    fmt TEXT := 'YYYY-MM-DD"T"HH24:MI"Z"';
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO assignment_revision (assignment_id, changed_by, field, new_value)
        VALUES (NEW.assignment_id, NEW.created_by, 'created', NEW.title);
        RETURN NULL;
    END IF;
    IF NEW.title IS DISTINCT FROM OLD.title THEN
        INSERT INTO assignment_revision (assignment_id, changed_by, field, old_value, new_value)
        VALUES (NEW.assignment_id, uid, 'title', OLD.title, NEW.title);
    END IF;
    IF NEW.description IS DISTINCT FROM OLD.description THEN
        INSERT INTO assignment_revision (assignment_id, changed_by, field, old_value, new_value)
        VALUES (NEW.assignment_id, uid, 'description', OLD.description, NEW.description);
    END IF;
    IF NEW.deadline IS DISTINCT FROM OLD.deadline THEN
        INSERT INTO assignment_revision (assignment_id, changed_by, field, old_value, new_value)
        VALUES (NEW.assignment_id, uid, 'deadline',
                to_char(OLD.deadline AT TIME ZONE 'UTC', fmt), to_char(NEW.deadline AT TIME ZONE 'UTC', fmt));
    END IF;
    IF NEW.confirmed_by IS DISTINCT FROM OLD.confirmed_by THEN
        INSERT INTO assignment_revision (assignment_id, changed_by, field, new_value)
        VALUES (NEW.assignment_id, uid, 'confirmed', NEW.confirmed_by::TEXT);
    END IF;
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        INSERT INTO assignment_revision (assignment_id, changed_by, field, old_value)
        VALUES (NEW.assignment_id, uid, 'deleted', OLD.title);
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER trg_assignment_audit AFTER INSERT OR UPDATE ON assignment
    FOR EACH ROW EXECUTE FUNCTION assignment_audit();
