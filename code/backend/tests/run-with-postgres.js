import { randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import pg from 'pg'

const { Pool } = pg
const root = resolve(import.meta.dirname, '..')
const containerName = `qlgym-cap06b1-test-${randomUUID()}`
const databaseName = `cap06b1_${randomBytes(8).toString('hex')}`
const bootstrapPassword = randomBytes(32).toString('base64url')
const migrationPassword = randomBytes(32).toString('base64url')
const runtimePassword = randomBytes(32).toString('base64url')
const jwtSecret = randomBytes(32).toString('hex')
const isolationMarker = randomBytes(32).toString('base64url')
let containerCreated = false
let bootstrapPool
let migrationPool
let runtimePool

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    ...options,
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    const output = redact(`${result.stdout || ''}${result.stderr || ''}`)
    throw new Error(`${command} exited with status ${result.status}.\n${output}`)
  }
  return result.stdout.trim()
}

function redact(output) {
  return output.replace(/postgres(?:ql)?:\/\/\S+/gi, '[database URL redacted]')
}

function connectionString(user, password) {
  const url = new URL(`postgresql://${user}:${password}@127.0.0.1:${port}/${databaseName}`)
  url.searchParams.set('schema', 'public')
  return url.toString()
}

const quoteLiteral = (value) => `'${value.replaceAll("'", "''")}'`

async function waitForPostgres() {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      await bootstrapPool.query('SELECT 1')
      return
    } catch {
      await new Promise((resolveWait) => setTimeout(resolveWait, 300))
    }
  }
  throw new Error('The disposable PostgreSQL container did not become ready in time.')
}

async function createRoles() {
  await bootstrapPool.query(`
    CREATE ROLE qlgym_migrator LOGIN PASSWORD ${quoteLiteral(migrationPassword)}
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
    CREATE ROLE qlgym_runtime LOGIN PASSWORD ${quoteLiteral(runtimePassword)}
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
    GRANT CONNECT, CREATE ON DATABASE ${databaseName} TO qlgym_migrator;
    GRANT CONNECT ON DATABASE ${databaseName} TO qlgym_runtime;
    REVOKE CREATE ON DATABASE ${databaseName} FROM PUBLIC;
    ALTER SCHEMA public OWNER TO qlgym_migrator;
    REVOKE CREATE ON SCHEMA public FROM PUBLIC;
    GRANT USAGE ON SCHEMA public TO qlgym_runtime;
  `)
}

async function createLegacyFixtures() {
  const legacy = {
    userId: '00000000-0000-0000-0000-000000000001',
    memberId: '00000000-0000-0000-0000-000000000002',
    packageId: '00000000-0000-0000-0000-000000000003',
    membershipId: '00000000-0000-0000-0000-000000000004',
    trainerId: '00000000-0000-0000-0000-000000000005',
    roomId: '00000000-0000-0000-0000-000000000006',
    classId: '00000000-0000-0000-0000-000000000007',
    registrationId: '00000000-0000-0000-0000-000000000008',
    renewalId: '00000000-0000-0000-0000-000000000009',
    suspensionId: '00000000-0000-0000-0000-000000000010',
    auditId: '00000000-0000-0000-0000-000000000011',
  }

  await migrationPool.query(
    `INSERT INTO users (id, username, password_hash, full_name, role, updated_at)
     VALUES ($1, 'legacy-manager', 'not-a-real-password-hash', 'Legacy Manager', 'MANAGER', now())`,
    [legacy.userId],
  )
  await migrationPool.query(
    `INSERT INTO members (id, full_name, phone, status, updated_at)
     VALUES ($1, 'Legacy Member', '+10000000001', 'ACTIVE', now())`,
    [legacy.memberId],
  )
  await migrationPool.query(
    `INSERT INTO membership_packages (id, name, price, duration_days, status, updated_at)
     VALUES ($1, 'Legacy Package', 49.90, 30, 'AVAILABLE', now())`,
    [legacy.packageId],
  )
  await migrationPool.query(
    `INSERT INTO memberships
       (id, member_id, package_id, start_date, end_date, price_at_signup, status, created_by_id, updated_at)
     VALUES ($1, $2, $3, DATE '2099-01-01', DATE '2099-01-30', 49.90, 'ACTIVE', $4, now())`,
    [legacy.membershipId, legacy.memberId, legacy.packageId, legacy.userId],
  )
  await migrationPool.query(
    `INSERT INTO trainers (id, full_name, phone, specialty, status, updated_at)
     VALUES ($1, 'Legacy Trainer', '+10000000002', 'General', 'ACTIVE', now())`,
    [legacy.trainerId],
  )
  await migrationPool.query(
    `INSERT INTO rooms (id, name, capacity, updated_at)
     VALUES ($1, 'Legacy Room', 20, now())`,
    [legacy.roomId],
  )
  await migrationPool.query(
    `INSERT INTO gym_classes
       (id, name, trainer_id, room_id, weekday, start_time, end_time, capacity, updated_at)
     VALUES ($1, 'Legacy Class', $2, $3, 1, '08:00', '09:00', 10, now())`,
    [legacy.classId, legacy.trainerId, legacy.roomId],
  )
  await migrationPool.query(
    `INSERT INTO class_registrations (id, member_id, class_id, membership_id, created_by_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [legacy.registrationId, legacy.memberId, legacy.classId, legacy.membershipId, legacy.userId],
  )
  await migrationPool.query(
    `INSERT INTO membership_renewals
       (id, membership_id, renewed_by_id, days_added, previous_end_date, resulting_end_date)
     VALUES ($1, $2, $3, 30, DATE '2099-01-30', DATE '2099-03-01')`,
    [legacy.renewalId, legacy.membershipId, legacy.userId],
  )
  await migrationPool.query(
    `INSERT INTO membership_suspensions (id, membership_id, performed_by_id, reason)
     VALUES ($1, $2, $3, 'Legacy suspension')`,
    [legacy.suspensionId, legacy.membershipId, legacy.userId],
  )
  await migrationPool.query(
    `INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id)
     VALUES ($1, $2, 'CREATE', 'Legacy', $3)`,
    [legacy.auditId, legacy.userId, legacy.memberId],
  )
}

async function initializeDisposableDatabase() {
  run('docker', [
    'run', '--detach', '--name', containerName,
    '--env', 'POSTGRES_USER=cap06b1_bootstrap',
    '--env', `POSTGRES_PASSWORD=${bootstrapPassword}`,
    '--env', `POSTGRES_DB=${databaseName}`,
    '--publish', '127.0.0.1::5432',
    'postgres:17-alpine',
  ])
  containerCreated = true
  const portMapping = run('docker', ['port', containerName, '5432/tcp'])
  const match = portMapping.match(/:(\d+)$/)
  if (!match) throw new Error('Could not determine the disposable PostgreSQL port.')
  port = match[1]

  bootstrapPool = new Pool({ connectionString: connectionString('cap06b1_bootstrap', bootstrapPassword) })
  await waitForPostgres()
  await createRoles()

  const migrationUrl = connectionString('qlgym_migrator', migrationPassword)
  migrationPool = new Pool({ connectionString: migrationUrl })
  const initSql = await readFile(
    resolve(root, 'prisma/migrations/20261205070706_init/migration.sql'),
    'utf8',
  )
  await migrationPool.query(initSql)
  await createLegacyFixtures()

  run('npm', ['run', 'db:resolve-init'], {
    env: {
      ...process.env,
      DATABASE_URL: '',
      MIGRATION_DATABASE_URL: migrationUrl,
    },
  })
  run('npm', ['run', 'db:deploy'], {
    env: {
      ...process.env,
      DATABASE_URL: '',
      MIGRATION_DATABASE_URL: migrationUrl,
    },
  })

  await migrationPool.query(`
    CREATE TABLE public.cap06b1_test_guard (
      id integer PRIMARY KEY CHECK (id = 1),
      marker text NOT NULL
    );
  `)
  await migrationPool.query(
    'INSERT INTO public.cap06b1_test_guard (id, marker) VALUES (1, $1)',
    [isolationMarker],
  )
  await migrationPool.query('GRANT SELECT ON public.cap06b1_test_guard TO qlgym_runtime')

  const runtimeUrl = connectionString('qlgym_runtime', runtimePassword)
  const seedEnvironment = {
    ...process.env,
    DATABASE_URL: runtimeUrl,
    MIGRATION_DATABASE_URL: '',
    JWT_SECRET: jwtSecret,
    SEED_ADMIN_USERNAME: `cap06b1_seed_${databaseName}`,
    SEED_ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
  }
  run('npm', ['run', 'db:seed'], { env: seedEnvironment })
  run('npm', ['run', 'db:seed'], { env: seedEnvironment })
}

let port
try {
  await initializeDisposableDatabase()
  const migrationUrl = connectionString('qlgym_migrator', migrationPassword)
  const runtimeUrl = connectionString('qlgym_runtime', runtimePassword)
  runtimePool = new Pool({ connectionString: runtimeUrl })
  const result = spawnSync(process.execPath, [
    '--import', 'tsx',
    '--import', './tests/setup-env.js',
    '--test',
    './tests/health.test.js',
    './tests/db/schema-hardening.integration.js',
    './tests/db/security.integration.test.js',
    './tests/api/master-data.integration.test.js',
  ], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: runtimeUrl,
      MIGRATION_DATABASE_URL: migrationUrl,
      CAP06A_TEST_DATABASE_URL: migrationUrl,
      CAP06B_TEST_DATABASE_URL: runtimeUrl,
      CAP_TEST_ISOLATION_MARKER: isolationMarker,
      JWT_SECRET: jwtSecret,
    },
  })
  if (result.error) throw result.error
  process.stdout.write(redact(result.stdout || ''))
  process.stderr.write(redact(result.stderr || ''))
  if (result.status !== 0) {
    throw new Error(`PostgreSQL integration tests exited with status ${result.status}.`)
  }
} finally {
  await Promise.all([
    bootstrapPool?.end(),
    migrationPool?.end(),
    runtimePool?.end(),
  ].filter(Boolean))
  if (containerCreated) {
    run('docker', ['rm', '--force', containerName])
  }
}
