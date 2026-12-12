import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import pg from 'pg'

const connectionString = process.env.CAP06A_TEST_DATABASE_URL
if (!connectionString) {
  throw new Error('CAP06A_TEST_DATABASE_URL must point to the isolated CAP06A PostgreSQL test database.')
}

const databaseUrl = new URL(connectionString)
if (!['127.0.0.1', 'localhost', '::1'].includes(databaseUrl.hostname) || !/^\/cap06b1_[a-f0-9]{16}$/.test(databaseUrl.pathname)) {
  throw new Error('CAP06A integration tests require the randomly named disposable database from npm test.')
}

const { Pool } = pg
const pool = new Pool({ connectionString })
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

before(async () => {
  const { rows } = await pool.query(`
    SELECT current_database() AS database,
           (SELECT marker FROM public.cap06b1_test_guard WHERE id = 1) AS marker
  `)
  assert.match(rows[0].database, /^cap06b1_[a-f0-9]{16}$/)
  assert.equal(rows[0].marker, process.env.CAP_TEST_ISOLATION_MARKER)
})

after(async () => {
  await pool.end()
})

async function createMember() {
  const id = randomUUID()
  const phone = `+1${randomUUID().replace(/\D/g, '').slice(0, 10)}`
  const memberCode = `TEST-${id}`
  await pool.query(
    `INSERT INTO members (id, member_code, joined_at, full_name, phone, status, updated_at)
     VALUES ($1, $2, CURRENT_DATE, 'CAP06A Test Member', $3, 'ACTIVE', now())`,
    [id, memberCode, phone],
  )
  return { id, memberCode }
}

async function createMembership(memberId, status = 'ACTIVE') {
  const id = randomUUID()
  await pool.query(
    `INSERT INTO memberships
       (id, member_id, package_id, start_date, end_date, price_at_signup, status, created_by_id, updated_at)
     VALUES ($1, $2, $3, DATE '2099-01-01', DATE '2099-01-30', 100.00, $4, $5, now())`,
    [id, memberId, legacy.packageId, status, legacy.userId],
  )
  return id
}

async function createRoom(capacity = 10) {
  const id = randomUUID()
  await pool.query(
    'INSERT INTO rooms (id, name, capacity, updated_at) VALUES ($1, $2, $3, now())',
    [id, `CAP06A-${id}`, capacity],
  )
  return id
}

async function createTrainer() {
  const id = randomUUID()
  await pool.query(
    `INSERT INTO trainers (id, full_name, phone, specialty, status, updated_at)
     VALUES ($1, 'CAP06A Test Trainer', $2, 'General', 'ACTIVE', now())`,
    [id, `+1${randomUUID().replace(/\D/g, '').slice(0, 10)}`],
  )
  return id
}

async function createClass({ capacity = 3, roomId, trainerId, weekday = 3, startTime = '10:00', endTime = '11:00' }) {
  const id = randomUUID()
  await pool.query(
    `INSERT INTO gym_classes
       (id, name, trainer_id, room_id, weekday, start_time, end_time, capacity, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
    [id, `CAP06A-${id}`, trainerId, roomId, weekday, startTime, endTime, capacity],
  )
  return id
}

async function insertRegistration({ memberId, classId, membershipId, status = 'REGISTERED' }) {
  return pool.query(
    `INSERT INTO class_registrations (id, member_id, class_id, membership_id, created_by_id, status)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [randomUUID(), memberId, classId, membershipId, legacy.userId, status],
  )
}

function expectSqlState(operation, codes) {
  return assert.rejects(operation, (error) => codes.includes(error.code))
}

test('migration preserves legacy rows and leaves unverifiable package history unset', async () => {
  const { rows } = await pool.query(
    `SELECT member.member_code, member.joined_at, member.created_at::date AS created_date,
            membership.package_name_snapshot, membership.package_price_snapshot,
            renewal.package_name_snapshot AS renewal_name_snapshot,
            suspension.end_date_before, gym_class.registered_count
     FROM members member
     JOIN memberships membership ON membership.id = $1
     JOIN membership_renewals renewal ON renewal.id = $2
     JOIN membership_suspensions suspension ON suspension.id = $3
     JOIN gym_classes gym_class ON gym_class.id = $4
     WHERE member.id = $5`,
    [legacy.membershipId, legacy.renewalId, legacy.suspensionId, legacy.classId, legacy.memberId],
  )

  assert.equal(rows.length, 1)
  assert.equal(rows[0].member_code, `LEGACY-${legacy.memberId}`)
  assert.equal(rows[0].joined_at.toISOString().slice(0, 10), rows[0].created_date.toISOString().slice(0, 10))
  assert.equal(rows[0].package_name_snapshot, null)
  assert.equal(rows[0].package_price_snapshot, null)
  assert.equal(rows[0].renewal_name_snapshot, null)
  assert.equal(rows[0].end_date_before, null)
  assert.equal(rows[0].registered_count, 1)
})

test('member codes are unique and new memberships capture package snapshots', async () => {
  const duplicate = randomUUID()
  await expectSqlState(
    pool.query(
      `INSERT INTO members (id, member_code, joined_at, full_name, phone, status, updated_at)
       VALUES ($1, $2, CURRENT_DATE, 'Duplicate Code', $3, 'ACTIVE', now())`,
      [duplicate, `LEGACY-${legacy.memberId}`, `+1${randomUUID().replace(/\D/g, '').slice(0, 10)}`],
    ),
    ['23505'],
  )

  const member = await createMember()
  const membershipId = await createMembership(member.id)
  const { rows } = await pool.query(
    `SELECT membership.package_name_snapshot, membership.package_price_snapshot,
            membership.package_duration_days_snapshot
     FROM memberships membership WHERE membership.id = $1`,
    [membershipId],
  )
  assert.equal(rows[0].package_name_snapshot, 'Legacy Package')
  assert.equal(Number(rows[0].package_price_snapshot), 49.9)
  assert.equal(rows[0].package_duration_days_snapshot, 30)
})

test('one current membership is enforced while historical memberships remain allowed', async () => {
  await expectSqlState(createMembership(legacy.memberId, 'SUSPENDED'), ['23505'])
  const historicalId = randomUUID()
  await pool.query(
    `INSERT INTO memberships
       (id, member_id, package_id, start_date, end_date, price_at_signup, status, created_by_id, updated_at)
     VALUES ($1, $2, $3, DATE '2020-01-01', DATE '2020-01-30', 40.00, 'EXPIRED', $4, now())`,
    [historicalId, legacy.memberId, legacy.packageId, legacy.userId],
  )
  const { rows } = await pool.query(
    'SELECT count(*)::integer AS count FROM memberships WHERE member_id = $1',
    [legacy.memberId],
  )
  assert.equal(rows[0].count, 2)
})

test('membership dates and prices are constrained', async () => {
  const member = await createMember()
  await expectSqlState(
    pool.query(
      `INSERT INTO memberships
         (id, member_id, package_id, start_date, end_date, price_at_signup, status, created_by_id, updated_at)
       VALUES ($1, $2, $3, DATE '2099-02-01', DATE '2099-01-01', 100.00, 'ACTIVE', $4, now())`,
      [randomUUID(), member.id, legacy.packageId, legacy.userId],
    ),
    ['23514'],
  )
})

test('active class registrations are unique and cancelled registrations can be replaced', async () => {
  await expectSqlState(
    insertRegistration({
      memberId: legacy.memberId,
      classId: legacy.classId,
      membershipId: legacy.membershipId,
    }),
    ['23505'],
  )

  await pool.query(
    `UPDATE class_registrations SET status = 'CANCELLED', cancelled_at = now() WHERE id = $1`,
    [legacy.registrationId],
  )
  await insertRegistration({
    memberId: legacy.memberId,
    classId: legacy.classId,
    membershipId: legacy.membershipId,
  })

  const { rows } = await pool.query(
    'SELECT registered_count FROM gym_classes WHERE id = $1',
    [legacy.classId],
  )
  assert.equal(rows[0].registered_count, 1)
})

test('a registration cannot use another members membership', async () => {
  const otherMember = await createMember()
  const roomId = await createRoom()
  const trainerId = await createTrainer()
  const classId = await createClass({ roomId, trainerId })

  await expectSqlState(
    insertRegistration({
      memberId: otherMember.id,
      classId,
      membershipId: legacy.membershipId,
    }),
    ['23503'],
  )
  const { rows } = await pool.query(
    'SELECT registered_count FROM gym_classes WHERE id = $1',
    [classId],
  )
  assert.equal(rows[0].registered_count, 0)
})

test('class capacity cannot exceed room capacity or be reduced below its registrations', async () => {
  const roomId = await createRoom(2)
  const trainerId = await createTrainer()
  await expectSqlState(
    createClass({ capacity: 3, roomId, trainerId }),
    ['23514'],
  )

  await expectSqlState(
    pool.query('UPDATE rooms SET capacity = 1 WHERE id = $1', [legacy.roomId]),
    ['23514'],
  )
})

test('trainer and room overlaps are rejected while adjacent classes are allowed', async () => {
  const secondRoomId = await createRoom()
  const secondTrainerId = await createTrainer()

  await expectSqlState(
    createClass({
      capacity: 2,
      roomId: secondRoomId,
      trainerId: legacy.trainerId,
      weekday: 1,
      startTime: '08:30',
      endTime: '09:30',
    }),
    ['23P01'],
  )
  await expectSqlState(
    createClass({
      capacity: 2,
      roomId: legacy.roomId,
      trainerId: secondTrainerId,
      weekday: 1,
      startTime: '08:30',
      endTime: '09:30',
    }),
    ['23P01'],
  )

  const adjacentId = await createClass({
    capacity: 2,
    roomId: legacy.roomId,
    trainerId: legacy.trainerId,
    weekday: 1,
    startTime: '09:00',
    endTime: '10:00',
  })
  assert.ok(adjacentId)
})

test('only one suspension may remain open per membership and snapshots are captured', async () => {
  const member = await createMember()
  const membershipId = await createMembership(member.id, 'SUSPENDED')
  const insertSuspension = (id) => pool.query(
    `INSERT INTO membership_suspensions (id, membership_id, performed_by_id, reason)
     VALUES ($1, $2, $3, 'Test suspension')`,
    [id, membershipId, legacy.userId],
  )

  const suspensionId = randomUUID()
  await insertSuspension(suspensionId)
  await expectSqlState(insertSuspension(randomUUID()), ['23505'])

  const { rows } = await pool.query(
    'SELECT end_date_before FROM membership_suspensions WHERE id = $1',
    [suspensionId],
  )
  assert.equal(rows[0].end_date_before.toISOString().slice(0, 10), '2099-01-30')

  await pool.query(
    `UPDATE membership_suspensions
     SET reactivated_at = now(), reactivated_by_id = $2, end_date_after = DATE '2099-01-31'
     WHERE id = $1`,
    [suspensionId, legacy.userId],
  )
  await insertSuspension(randomUUID())
})

test('renewals capture package facts at insertion without fabricating legacy snapshots', async () => {
  const renewalId = randomUUID()
  await pool.query(
    `INSERT INTO membership_renewals
       (id, membership_id, renewed_by_id, days_added, previous_end_date, resulting_end_date)
     VALUES ($1, $2, $3, 30, DATE '2099-01-30', DATE '2099-03-01')`,
    [renewalId, legacy.membershipId, legacy.userId],
  )
  const { rows } = await pool.query(
    `SELECT package_name_snapshot, package_price_snapshot, package_duration_days_snapshot
     FROM membership_renewals WHERE id = $1`,
    [renewalId],
  )
  assert.equal(rows[0].package_name_snapshot, 'Legacy Package')
  assert.equal(Number(rows[0].package_price_snapshot), 49.9)
  assert.equal(rows[0].package_duration_days_snapshot, 30)
})

test('class capacity remains correct under concurrent registrations', async () => {
  const roomId = await createRoom(2)
  const trainerId = await createTrainer()
  const classId = await createClass({ capacity: 1, roomId, trainerId, weekday: 4 })
  const members = await Promise.all([createMember(), createMember()])
  const memberships = await Promise.all(members.map((member) => createMembership(member.id)))

  const attempts = members.map(async (member, index) => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(
        `INSERT INTO class_registrations
           (id, member_id, class_id, membership_id, created_by_id, status)
         VALUES ($1, $2, $3, $4, $5, 'REGISTERED')`,
        [randomUUID(), member.id, classId, memberships[index], legacy.userId],
      )
      await client.query('COMMIT')
      return true
    } catch (error) {
      await client.query('ROLLBACK')
      if (['23514', '23P01', '23505'].includes(error.code)) return false
      throw error
    } finally {
      client.release()
    }
  })

  const results = await Promise.all(attempts)
  assert.equal(results.filter(Boolean).length, 1)
  const { rows } = await pool.query(
    `SELECT gym_class.registered_count,
            count(registration.id)::integer AS registrations
     FROM gym_classes gym_class
     LEFT JOIN class_registrations registration
       ON registration.class_id = gym_class.id AND registration.status = 'REGISTERED'
     WHERE gym_class.id = $1
     GROUP BY gym_class.id`,
    [classId],
  )
  assert.equal(rows[0].registered_count, 1)
  assert.equal(rows[0].registrations, 1)
})

test('audit log records reject updates and deletes', async () => {
  await expectSqlState(
    pool.query('UPDATE audit_logs SET action = $2 WHERE id = $1', [legacy.auditId, 'ALTERED']),
    ['55000'],
  )
  await expectSqlState(
    pool.query('DELETE FROM audit_logs WHERE id = $1', [legacy.auditId]),
    ['55000'],
  )
})
