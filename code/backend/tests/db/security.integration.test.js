import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import pg from 'pg'

const { Pool } = pg
const migrationPool = new Pool({
  connectionString: process.env.CAP06A_TEST_DATABASE_URL,
})
const runtimePool = new Pool({
  connectionString: process.env.CAP06B_TEST_DATABASE_URL,
})

before(async () => {
  const { rows } = await runtimePool.query(`
    SELECT current_database() AS database,
           marker
    FROM public.cap06b1_test_guard
    WHERE id = 1
  `)
  assert.match(rows[0].database, /^cap06b1_[a-f0-9]{16}$/)
  assert.equal(rows[0].marker, process.env.CAP_TEST_ISOLATION_MARKER)
})

after(async () => {
  await Promise.all([migrationPool.end(), runtimePool.end()])
})

test('migration role owns schema and can deploy migrations without superuser privileges', async () => {
  const { rows } = await migrationPool.query(`
    SELECT current_user AS role,
           role.rolsuper AS is_superuser,
           role.rolcreatedb AS can_create_database,
           role.rolcreaterole AS can_create_roles,
           has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_in_database,
           has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_schema_objects
    FROM pg_roles role
    WHERE role.rolname = current_user
  `)
  assert.equal(rows[0].role, 'qlgym_migrator')
  assert.equal(rows[0].is_superuser, false)
  assert.equal(rows[0].can_create_database, false)
  assert.equal(rows[0].can_create_roles, false)
  assert.equal(rows[0].can_create_in_database, true)
  assert.equal(rows[0].can_create_schema_objects, true)
})

test('runtime role cannot alter audit protection or mutate audit rows', async () => {
  const { rows } = await runtimePool.query(`
    SELECT current_user AS role,
           role.rolsuper AS is_superuser,
           role.rolcreatedb AS can_create_database,
           role.rolcreaterole AS can_create_roles,
           role.rolinherit AS can_inherit_roles,
           has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_in_database,
           has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_schema_objects,
           has_table_privilege(current_user, 'public.audit_logs', 'SELECT') AS can_read_audit,
           has_table_privilege(current_user, 'public.audit_logs', 'INSERT') AS can_append_audit,
           has_table_privilege(current_user, 'public.audit_logs', 'UPDATE') AS can_update_audit,
           has_table_privilege(current_user, 'public.audit_logs', 'DELETE') AS can_delete_audit,
           has_table_privilege(current_user, 'public.members', 'DELETE') AS can_delete_members,
           has_table_privilege(current_user, 'public.memberships', 'SELECT') AS can_read_memberships,
           has_table_privilege(current_user, 'public.class_registrations', 'INSERT') AS can_insert_registrations,
           has_column_privilege(current_user, 'public.gym_classes', 'registered_count', 'UPDATE') AS can_update_registered_count,
           has_column_privilege(current_user, 'public.members', 'created_at', 'UPDATE') AS can_update_created_at,
           has_table_privilege(current_user, 'public._prisma_migrations', 'SELECT') AS can_read_migrations,
           pg_has_role(current_user, 'qlgym_migrator', 'MEMBER') AS inherits_migration_role
    FROM pg_roles role
    WHERE role.rolname = current_user
  `)
  assert.equal(rows[0].role, 'qlgym_runtime')
  assert.equal(rows[0].is_superuser, false)
  assert.equal(rows[0].can_create_database, false)
  assert.equal(rows[0].can_create_roles, false)
  assert.equal(rows[0].can_inherit_roles, false)
  assert.equal(rows[0].can_create_in_database, false)
  assert.equal(rows[0].can_create_schema_objects, false)
  assert.equal(rows[0].can_read_audit, true)
  assert.equal(rows[0].can_append_audit, true)
  assert.equal(rows[0].can_update_audit, false)
  assert.equal(rows[0].can_delete_audit, false)
  assert.equal(rows[0].can_delete_members, false)
  assert.equal(rows[0].can_read_memberships, false)
  assert.equal(rows[0].can_insert_registrations, false)
  assert.equal(rows[0].can_update_registered_count, false)
  assert.equal(rows[0].can_update_created_at, false)
  assert.equal(rows[0].can_read_migrations, false)
  assert.equal(rows[0].inherits_migration_role, false)
  const memberships = await runtimePool.query(
    'SELECT count(*)::integer AS count FROM pg_auth_members WHERE member = current_user::regrole',
  )
  assert.equal(memberships.rows[0].count, 0)

  const { rows: trigger } = await migrationPool.query(`
    SELECT proc.prosecdef AS is_security_definer,
           role_owner.rolname AS owner,
           proc.proconfig AS configuration
    FROM pg_proc proc
    JOIN pg_roles role_owner ON role_owner.oid = proc.proowner
    WHERE proc.oid = 'public.corefit_maintain_registered_count()'::regprocedure
  `)
  assert.equal(trigger[0].is_security_definer, true)
  assert.equal(trigger[0].owner, 'qlgym_migrator')
  assert.ok(trigger[0].configuration.includes('search_path=pg_catalog, public'))

  await assert.rejects(
    runtimePool.query('ALTER TABLE public.audit_logs DISABLE TRIGGER audit_logs_reject_update_delete'),
    (error) => error.code === '42501',
  )
  await assert.rejects(
    runtimePool.query('DROP TRIGGER audit_logs_reject_update_delete ON public.audit_logs'),
    (error) => error.code === '42501',
  )
  await assert.rejects(
    runtimePool.query("UPDATE public.audit_logs SET action = 'ALTERED' WHERE false"),
    (error) => error.code === '42501',
  )
  await assert.rejects(
    runtimePool.query('DELETE FROM public.audit_logs WHERE false'),
    (error) => error.code === '42501',
  )
})

test('runtime role can append audit rows', async () => {
  const { rows } = await runtimePool.query(
    `INSERT INTO public.audit_logs (id, action, entity_type, entity_id)
     VALUES ($1, 'TEST', 'SecurityTest', $2)
     RETURNING id`,
    [randomUUID(), process.env.CAP_TEST_ISOLATION_MARKER],
  )
  assert.equal(rows.length, 1)
})
