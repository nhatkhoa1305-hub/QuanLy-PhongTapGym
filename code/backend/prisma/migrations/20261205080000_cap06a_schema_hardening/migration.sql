BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM memberships
    WHERE end_date < start_date OR price_at_signup < 0
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: invalid membership dates or prices exist';
  END IF;

  IF EXISTS (
    SELECT member_id
    FROM memberships
    WHERE status IN ('ACTIVE', 'SUSPENDED')
    GROUP BY member_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: members have multiple active/suspended memberships';
  END IF;

  IF EXISTS (
    SELECT membership_id
    FROM membership_suspensions
    WHERE reactivated_at IS NULL
    GROUP BY membership_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: memberships have multiple open suspensions';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM membership_renewals
    WHERE days_added <= 0 OR resulting_end_date <= previous_end_date
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: invalid membership renewal dates or duration exist';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM class_registrations registration
    JOIN memberships membership ON membership.id = registration.membership_id
    WHERE registration.member_id <> membership.member_id
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: registrations reference another member''s membership';
  END IF;

  IF EXISTS (
    SELECT member_id, class_id
    FROM class_registrations
    WHERE status = 'REGISTERED'
    GROUP BY member_id, class_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: duplicate active class registrations exist';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM gym_classes gym_class
    JOIN rooms room ON room.id = gym_class.room_id
    WHERE gym_class.capacity <= 0
       OR gym_class.capacity > room.capacity
       OR gym_class.weekday NOT BETWEEN 1 AND 7
       OR gym_class.start_time >= gym_class.end_time
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: invalid class schedule or capacity exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM rooms
    WHERE capacity <= 0
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: invalid room capacity exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM membership_packages
    WHERE price < 0 OR duration_days <= 0
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: invalid package price or duration exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM gym_classes first_class
    JOIN gym_classes second_class ON first_class.id < second_class.id
    WHERE first_class.status::text NOT IN ('CANCELLED', 'INACTIVE')
      AND second_class.status::text NOT IN ('CANCELLED', 'INACTIVE')
      AND first_class.weekday = second_class.weekday
      AND (
        first_class.trainer_id = second_class.trainer_id
        OR first_class.room_id = second_class.room_id
      )
      AND int4range(
        extract(epoch FROM first_class.start_time)::integer,
        extract(epoch FROM first_class.end_time)::integer,
        '[)'
      ) && int4range(
        extract(epoch FROM second_class.start_time)::integer,
        extract(epoch FROM second_class.end_time)::integer,
        '[)'
      )
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: overlapping trainer or room schedules exist';
  END IF;

  IF EXISTS (
    SELECT gym_class.id
    FROM gym_classes gym_class
    JOIN class_registrations registration ON registration.class_id = gym_class.id
    WHERE registration.status = 'REGISTERED'
    GROUP BY gym_class.id, gym_class.capacity
    HAVING count(*) > gym_class.capacity
  ) THEN
    RAISE EXCEPTION 'CAP06A preflight failed: registered class counts exceed class capacity';
  END IF;
END;
$$;

ALTER TABLE members
  ADD COLUMN member_code VARCHAR(50),
  ADD COLUMN joined_at DATE;

UPDATE members
SET member_code = 'LEGACY-' || id::text,
    joined_at = created_at::date;

ALTER TABLE members
  ALTER COLUMN member_code SET NOT NULL,
  ALTER COLUMN joined_at SET NOT NULL;

CREATE UNIQUE INDEX members_member_code_key ON members(member_code);

ALTER TABLE membership_packages
  ADD CONSTRAINT membership_packages_price_nonnegative_check CHECK (price >= 0),
  ADD CONSTRAINT membership_packages_duration_positive_check CHECK (duration_days > 0);

ALTER TABLE memberships
  ADD COLUMN replaces_membership_id UUID,
  ADD COLUMN package_name_snapshot VARCHAR(120),
  ADD COLUMN package_price_snapshot DECIMAL(12,2),
  ADD COLUMN package_duration_days_snapshot INTEGER,
  ADD COLUMN ended_at TIMESTAMPTZ(3),
  ADD COLUMN end_reason VARCHAR(255),
  ADD CONSTRAINT memberships_date_order_check CHECK (end_date >= start_date),
  ADD CONSTRAINT memberships_signup_price_nonnegative_check CHECK (price_at_signup >= 0),
  ADD CONSTRAINT memberships_package_snapshot_check CHECK (
    (package_name_snapshot IS NULL AND package_price_snapshot IS NULL AND package_duration_days_snapshot IS NULL)
    OR (
      package_name_snapshot IS NOT NULL AND btrim(package_name_snapshot) <> ''
      AND package_price_snapshot IS NOT NULL AND package_price_snapshot >= 0
      AND package_duration_days_snapshot IS NOT NULL AND package_duration_days_snapshot > 0
    )
  ),
  ADD CONSTRAINT memberships_replaces_membership_id_fkey
    FOREIGN KEY (replaces_membership_id) REFERENCES memberships(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT memberships_id_member_id_key UNIQUE (id, member_id);

CREATE UNIQUE INDEX memberships_replaces_membership_id_key
  ON memberships(replaces_membership_id);
CREATE UNIQUE INDEX memberships_one_current_per_member_key
  ON memberships(member_id)
  WHERE status IN ('ACTIVE', 'SUSPENDED');

CREATE FUNCTION corefit_set_membership_snapshot() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  package_name_value VARCHAR(120);
  package_price_value DECIMAL(12,2);
  package_duration_value INTEGER;
BEGIN
  SELECT name, price, duration_days
    INTO package_name_value, package_price_value, package_duration_value
    FROM membership_packages
    WHERE id = NEW.package_id
    FOR SHARE;

  NEW.package_name_snapshot := COALESCE(NEW.package_name_snapshot, package_name_value);
  NEW.package_price_snapshot := COALESCE(NEW.package_price_snapshot, package_price_value);
  NEW.package_duration_days_snapshot := COALESCE(NEW.package_duration_days_snapshot, package_duration_value);
  RETURN NEW;
END;
$$;

CREATE TRIGGER memberships_set_snapshot_before_insert
BEFORE INSERT ON memberships
FOR EACH ROW EXECUTE FUNCTION corefit_set_membership_snapshot();

ALTER TABLE membership_renewals
  ADD COLUMN package_name_snapshot VARCHAR(120),
  ADD COLUMN package_price_snapshot DECIMAL(12,2),
  ADD COLUMN package_duration_days_snapshot INTEGER,
  ADD CONSTRAINT membership_renewals_days_positive_check CHECK (days_added > 0),
  ADD CONSTRAINT membership_renewals_dates_check CHECK (resulting_end_date > previous_end_date),
  ADD CONSTRAINT membership_renewals_package_snapshot_check CHECK (
    (package_name_snapshot IS NULL AND package_price_snapshot IS NULL AND package_duration_days_snapshot IS NULL)
    OR (
      package_name_snapshot IS NOT NULL AND btrim(package_name_snapshot) <> ''
      AND package_price_snapshot IS NOT NULL AND package_price_snapshot >= 0
      AND package_duration_days_snapshot IS NOT NULL AND package_duration_days_snapshot > 0
    )
  );

CREATE FUNCTION corefit_set_renewal_snapshot() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  package_name_value VARCHAR(120);
  package_price_value DECIMAL(12,2);
  package_duration_value INTEGER;
BEGIN
  SELECT package.name, package.price, package.duration_days
    INTO package_name_value, package_price_value, package_duration_value
    FROM memberships membership
    JOIN membership_packages package ON package.id = membership.package_id
    WHERE membership.id = NEW.membership_id
    FOR SHARE OF membership, package;

  NEW.package_name_snapshot := COALESCE(NEW.package_name_snapshot, package_name_value);
  NEW.package_price_snapshot := COALESCE(NEW.package_price_snapshot, package_price_value);
  NEW.package_duration_days_snapshot := COALESCE(NEW.package_duration_days_snapshot, package_duration_value);
  RETURN NEW;
END;
$$;

CREATE TRIGGER membership_renewals_set_snapshot_before_insert
BEFORE INSERT ON membership_renewals
FOR EACH ROW EXECUTE FUNCTION corefit_set_renewal_snapshot();

ALTER TABLE membership_suspensions
  ADD COLUMN end_date_before DATE,
  ADD COLUMN reactivated_by_id UUID,
  ADD COLUMN end_date_after DATE,
  ADD CONSTRAINT membership_suspensions_end_dates_check CHECK (
    end_date_before IS NULL OR end_date_after IS NULL OR end_date_after >= end_date_before
  ),
  ADD CONSTRAINT membership_suspensions_reactivated_by_id_fkey
    FOREIGN KEY (reactivated_by_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX membership_suspensions_one_open_per_membership_key
  ON membership_suspensions(membership_id)
  WHERE reactivated_at IS NULL;

CREATE FUNCTION corefit_set_suspension_snapshot() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.end_date_before IS NULL THEN
    SELECT end_date
      INTO NEW.end_date_before
      FROM memberships
      WHERE id = NEW.membership_id
      FOR SHARE;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER membership_suspensions_set_snapshot_before_insert
BEFORE INSERT ON membership_suspensions
FOR EACH ROW EXECUTE FUNCTION corefit_set_suspension_snapshot();

ALTER TABLE rooms
  ADD CONSTRAINT rooms_capacity_positive_check CHECK (capacity > 0);

CREATE FUNCTION corefit_validate_room_capacity() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM gym_classes
    WHERE room_id = NEW.id AND capacity > NEW.capacity
  ) THEN
    RAISE EXCEPTION 'Room capacity cannot be lower than an assigned class capacity'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER rooms_validate_capacity_before_update
BEFORE UPDATE OF capacity ON rooms
FOR EACH ROW EXECUTE FUNCTION corefit_validate_room_capacity();

ALTER TABLE gym_classes
  ADD COLUMN registered_count INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT gym_classes_capacity_positive_check CHECK (capacity > 0),
  ADD CONSTRAINT gym_classes_registered_count_check
    CHECK (registered_count >= 0 AND registered_count <= capacity),
  ADD CONSTRAINT gym_classes_weekday_check CHECK (weekday BETWEEN 1 AND 7),
  ADD CONSTRAINT gym_classes_time_order_check CHECK (start_time < end_time);

UPDATE gym_classes gym_class
SET registered_count = (
  SELECT count(*)::integer
  FROM class_registrations registration
  WHERE registration.class_id = gym_class.id
    AND registration.status = 'REGISTERED'
);

CREATE FUNCTION corefit_validate_class_room_capacity() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  room_capacity INTEGER;
BEGIN
  SELECT capacity
    INTO room_capacity
    FROM rooms
    WHERE id = NEW.room_id
    FOR UPDATE;

  IF room_capacity IS NOT NULL AND NEW.capacity > room_capacity THEN
    RAISE EXCEPTION 'Class capacity cannot exceed room capacity'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER gym_classes_validate_room_capacity_before_write
BEFORE INSERT OR UPDATE OF room_id, capacity ON gym_classes
FOR EACH ROW EXECUTE FUNCTION corefit_validate_class_room_capacity();

CREATE FUNCTION corefit_maintain_registered_count() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'REGISTERED' THEN
      UPDATE gym_classes
      SET registered_count = registered_count + 1
      WHERE id = NEW.class_id
        AND status = 'OPEN'
        AND registered_count < capacity;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Class is not open or has reached capacity'
          USING ERRCODE = '23514';
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'REGISTERED'
       AND (NEW.status <> 'REGISTERED' OR NEW.class_id <> OLD.class_id) THEN
      UPDATE gym_classes
      SET registered_count = registered_count - 1
      WHERE id = OLD.class_id AND registered_count > 0;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Class registration counter is inconsistent'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    IF NEW.status = 'REGISTERED'
       AND (OLD.status <> 'REGISTERED' OR NEW.class_id <> OLD.class_id) THEN
      UPDATE gym_classes
      SET registered_count = registered_count + 1
      WHERE id = NEW.class_id
        AND status = 'OPEN'
        AND registered_count < capacity;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Class is not open or has reached capacity'
          USING ERRCODE = '23514';
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'REGISTERED' THEN
      UPDATE gym_classes
      SET registered_count = registered_count - 1
      WHERE id = OLD.class_id AND registered_count > 0;
    END IF;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

CREATE TRIGGER class_registrations_maintain_count
BEFORE INSERT OR UPDATE OF class_id, status OR DELETE ON class_registrations
FOR EACH ROW EXECUTE FUNCTION corefit_maintain_registered_count();

ALTER TABLE class_registrations
  DROP CONSTRAINT class_registrations_membership_id_fkey,
  ADD CONSTRAINT class_registrations_membership_id_member_id_fkey
    FOREIGN KEY (membership_id, member_id) REFERENCES memberships(id, member_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT class_registrations_id_member_id_key UNIQUE (id, member_id);

CREATE UNIQUE INDEX class_registrations_one_registered_per_member_class_key
  ON class_registrations(member_id, class_id)
  WHERE status = 'REGISTERED';

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE gym_classes
  ADD CONSTRAINT gym_classes_trainer_schedule_excl
    EXCLUDE USING gist (
      trainer_id WITH =,
      weekday WITH =,
      (int4range(
        extract(epoch FROM start_time)::integer,
        extract(epoch FROM end_time)::integer,
        '[)'
      )) WITH &&
    )
    WHERE (status NOT IN ('CANCELLED', 'INACTIVE')),
  ADD CONSTRAINT gym_classes_room_schedule_excl
    EXCLUDE USING gist (
      room_id WITH =,
      weekday WITH =,
      (int4range(
        extract(epoch FROM start_time)::integer,
        extract(epoch FROM end_time)::integer,
        '[)'
      )) WITH &&
    )
    WHERE (status NOT IN ('CANCELLED', 'INACTIVE'));

CREATE FUNCTION corefit_reject_audit_log_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit log records are append-only'
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER audit_logs_reject_update_delete
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION corefit_reject_audit_log_mutation();

COMMIT;
