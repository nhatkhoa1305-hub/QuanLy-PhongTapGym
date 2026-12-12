BEGIN;

DO $$
BEGIN
  IF current_user <> 'qlgym_migrator'
     OR (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'CAP06B.1 requires a non-superuser qlgym_migrator connection';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname = 'qlgym_runtime'
      AND rolcanlogin
      AND NOT rolsuper
      AND NOT rolcreatedb
      AND NOT rolcreaterole
      AND NOT rolreplication
      AND NOT rolbypassrls
      AND NOT rolinherit
  ) THEN
    RAISE EXCEPTION 'CAP06B.1 requires qlgym_runtime to be a non-inheriting least-privilege login';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_auth_members
    WHERE member = 'qlgym_runtime'::regrole
  ) THEN
    RAISE EXCEPTION 'CAP06B.1 requires qlgym_runtime to have no role memberships';
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO qlgym_runtime;
REVOKE CREATE ON SCHEMA public FROM qlgym_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;

REVOKE ALL PRIVILEGES
ON ALL TABLES IN SCHEMA public
FROM qlgym_runtime;

REVOKE ALL PRIVILEGES
ON ALL SEQUENCES IN SCHEMA public
FROM qlgym_runtime;

GRANT SELECT, INSERT
ON TABLE users, members, membership_packages, trainers, rooms, gym_classes
TO qlgym_runtime;

GRANT UPDATE (password_hash, status, updated_at)
ON TABLE users
TO qlgym_runtime;

GRANT UPDATE (member_code, joined_at, full_name, phone, email, birth_date, gender, address, status, updated_at)
ON TABLE members
TO qlgym_runtime;

GRANT UPDATE (name, price, duration_days, benefits, status, updated_at)
ON TABLE membership_packages
TO qlgym_runtime;

GRANT UPDATE (full_name, phone, email, specialty, status, updated_at)
ON TABLE trainers
TO qlgym_runtime;

GRANT UPDATE (name, capacity, updated_at)
ON TABLE rooms
TO qlgym_runtime;

GRANT UPDATE (name, description, trainer_id, room_id, weekday, start_time, end_time, capacity, status, updated_at)
ON TABLE gym_classes
TO qlgym_runtime;

REVOKE ALL PRIVILEGES
ON TABLE audit_logs
FROM qlgym_runtime;

GRANT SELECT, INSERT
ON TABLE audit_logs
TO qlgym_runtime;

REVOKE ALL PRIVILEGES
ON TABLE _prisma_migrations
FROM qlgym_runtime;

ALTER DEFAULT PRIVILEGES FOR ROLE qlgym_migrator IN SCHEMA public
REVOKE ALL ON TABLES FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE qlgym_migrator IN SCHEMA public
REVOKE ALL ON SEQUENCES FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE qlgym_migrator IN SCHEMA public
REVOKE ALL ON TABLES FROM qlgym_runtime;

ALTER DEFAULT PRIVILEGES FOR ROLE qlgym_migrator IN SCHEMA public
REVOKE ALL ON SEQUENCES FROM qlgym_runtime;

ALTER FUNCTION corefit_maintain_registered_count()
  SECURITY DEFINER;

ALTER FUNCTION corefit_maintain_registered_count()
  SET search_path = pg_catalog, public;

COMMIT;
