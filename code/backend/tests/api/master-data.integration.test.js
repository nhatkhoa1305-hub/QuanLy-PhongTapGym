import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import pg from 'pg'

const databaseUrl = process.env.CAP06B_TEST_DATABASE_URL
if (!databaseUrl) {
  throw new Error('CAP06B_TEST_DATABASE_URL is required; run the suite with npm test.')
}
if (process.env.DATABASE_URL !== databaseUrl) {
  throw new Error('DATABASE_URL must equal CAP06B_TEST_DATABASE_URL for integration tests.')
}

const parsedUrl = new URL(databaseUrl)
if (!['127.0.0.1', 'localhost', '::1'].includes(parsedUrl.hostname) || !/^\/cap06b1_[a-f0-9]{16}$/.test(parsedUrl.pathname)) {
  throw new Error('API integration tests require the randomly named disposable PostgreSQL database from npm test.')
}

const [{ app }, { prisma }] = await Promise.all([
  import('../../src/app.js'),
  import('../../src/lib/prisma.js'),
])
const { Pool } = pg
const migrationPool = new Pool({ connectionString: process.env.CAP06A_TEST_DATABASE_URL })
let server
let baseUrl
let managerToken
let receptionistToken
let memberToken
const suffix = randomUUID()

async function createLogin(role, username) {
  return prisma.user.create({
    data: {
      username,
      passwordHash: await bcrypt.hash('test-only-password', 4),
      fullName: `CAP06B ${role}`,
      role,
      status: 'ACTIVE',
    },
  })
}

async function login(username) {
  const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: 'test-only-password' }),
  })
  assert.equal(response.status, 200)
  return (await response.json()).data.accessToken
}

async function api(path, { method = 'GET', token = managerToken, body, query } = {}) {
  const url = new URL(`/api/v1${path}`, baseUrl)
  if (query) {
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value))
  }
  const response = await fetch(url, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { response, body: await response.json() }
}

before(async () => {
  const db = await prisma.$queryRaw`
    SELECT current_database() AS database,
           (SELECT marker FROM public.cap06b1_test_guard WHERE id = 1) AS marker
  `
  assert.match(db[0].database, /^cap06b1_[a-f0-9]{16}$/)
  assert.equal(db[0].marker, process.env.CAP_TEST_ISOLATION_MARKER)

  await createLogin('MANAGER', `manager-${suffix}`)
  await createLogin('RECEPTIONIST', `reception-${suffix}`)
  await createLogin('MEMBER', `member-${suffix}`)

  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`

  managerToken = await login(`manager-${suffix}`)
  receptionistToken = await login(`reception-${suffix}`)
  memberToken = await login(`member-${suffix}`)
})

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
  await Promise.all([prisma.$disconnect(), migrationPool.end()])
})

test('authentication, token validity, live account status, and manager-only writes are enforced', async () => {
    const anonymous = await api('/members', { token: null })
    assert.equal(anonymous.response.status, 401)
    assert.equal(anonymous.body.error.code, 'UNAUTHORIZED')

    const manager = await prisma.user.findUniqueOrThrow({ where: { username: `manager-${suffix}` } })
    const expiredToken = jwt.sign({ sub: manager.id }, process.env.JWT_SECRET || 'test-secret', { expiresIn: -1 })
    const expiredRequest = await api('/members', { token: expiredToken })
    assert.equal(expiredRequest.response.status, 401)
    const invalidSignatureToken = jwt.sign({ sub: manager.id }, 'invalid-signature-secret')
    const invalidSignatureRequest = await api('/members', { token: invalidSignatureToken })
    assert.equal(invalidSignatureRequest.response.status, 401)

    const receptionistRead = await api('/members', { token: receptionistToken })
    assert.equal(receptionistRead.response.status, 200)

    const memberRead = await api('/members', { token: memberToken })
    assert.equal(memberRead.response.status, 403)
    const memberTrainerRead = await api('/trainers', { token: memberToken })
    assert.equal(memberTrainerRead.response.status, 403)

    const forbiddenWrite = await api('/rooms', {
      method: 'POST',
      token: receptionistToken,
      body: { name: `Forbidden-${suffix}`, capacity: 5 },
    })
    assert.equal(forbiddenWrite.response.status, 403)

    await prisma.user.update({
      where: { username: `manager-${suffix}` },
      data: { status: 'INACTIVE' },
    })
    const inactiveTokenRequest = await api('/packages', { token: managerToken })
    assert.equal(inactiveTokenRequest.response.status, 401)
    await prisma.user.update({
      where: { username: `manager-${suffix}` },
      data: { status: 'ACTIVE' },
    })
})

test('members support create, search, pagination, update, status changes, and not-found handling', async () => {
    const memberInput = {
      memberCode: `M-${suffix}`,
      joinedAt: '2026-12-05',
      fullName: `CAP06B Member ${suffix}`,
      phone: `+1${suffix.replaceAll('-', '').slice(0, 10)}`,
      email: `member-${suffix}@example.test`,
      birthDate: '2000-02-29',
    }
    const created = await api('/members', { method: 'POST', body: memberInput })
    assert.equal(created.response.status, 201)
    assert.equal(created.body.data.memberCode, memberInput.memberCode)
    assert.equal(created.body.data.joinedAt, memberInput.joinedAt)
    assert.equal(created.body.data.status, 'ACTIVE')
    assert.equal(typeof created.body.data.id, 'string')

    const searched = await api('/members', { query: { q: memberInput.phone, page: 1, limit: 1 } })
    assert.equal(searched.response.status, 200)
    assert.equal(searched.body.data.items.length, 1)
    assert.equal(searched.body.data.pagination.total, 1)
    assert.equal(searched.body.data.pagination.limit, 1)

    const detail = await api(`/members/${created.body.data.id}`)
    assert.equal(detail.response.status, 200)
    const missingMember = await api(`/members/${randomUUID()}`)
    assert.equal(missingMember.response.status, 404)

    const updated = await api(`/members/${created.body.data.id}`, {
      method: 'PATCH',
      body: { fullName: 'Updated CAP06B Member' },
    })
    assert.equal(updated.response.status, 200)
    assert.equal(updated.body.data.fullName, 'Updated CAP06B Member')

    const status = await api(`/members/${created.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'INACTIVE' },
    })
    assert.equal(status.response.status, 200)
    assert.equal(status.body.data.status, 'INACTIVE')

    const auditCountBeforeDuplicate = await prisma.auditLog.count({
      where: {
        userId: (await prisma.user.findUniqueOrThrow({ where: { username: `manager-${suffix}` } })).id,
        entityType: 'Member',
        entityId: created.body.data.id,
      },
    })
    const duplicateCode = await api('/members', {
      method: 'POST',
      body: {
        ...memberInput,
        memberCode: memberInput.memberCode,
        phone: `+2${suffix.replaceAll('-', '').slice(0, 10)}`,
        email: null,
      },
    })
    assert.equal(duplicateCode.response.status, 409)
    assert.equal(duplicateCode.body.error.code, 'DUPLICATE_RESOURCE')
    const duplicatePhone = await api('/members', {
      method: 'POST',
      body: {
        ...memberInput,
        memberCode: `UNIQUE-${suffix}`,
        phone: memberInput.phone,
        email: null,
      },
    })
    assert.equal(duplicatePhone.response.status, 409)
    assert.equal(
      await prisma.auditLog.count({
        where: {
          userId: (await prisma.user.findUniqueOrThrow({ where: { username: `manager-${suffix}` } })).id,
          entityType: 'Member',
          entityId: created.body.data.id,
        },
      }),
      auditCountBeforeDuplicate,
    )

    const invalidSystemField = await api('/members', {
      method: 'POST',
      body: { ...memberInput, id: randomUUID() },
    })
    assert.equal(invalidSystemField.response.status, 400)
    assert.equal(invalidSystemField.body.error.code, 'VALIDATION_ERROR')

    const invalidAdminField = await api('/members', {
      method: 'POST',
      body: { ...memberInput, memberCode: `ROLE-${suffix}`, status: 'INACTIVE' },
    })
    assert.equal(invalidAdminField.response.status, 400)

    const invalidStatus = await api(`/members/${created.body.data.id}`, {
      method: 'PATCH',
      body: { status: 'INACTIVE' },
    })
    assert.equal(invalidStatus.response.status, 400)

    const deleteAttempt = await api(`/members/${created.body.data.id}`, { method: 'DELETE' })
    assert.equal(deleteAttempt.response.status, 404)
})

test('an audit insert failure rolls back the corresponding API mutation', async () => {
  const auditConstraint = `cap06b1_audit_failure_${randomUUID().replaceAll('-', '')}`
  const memberCode = `AUDIT-${suffix}`
  await migrationPool.query(
    `ALTER TABLE public.audit_logs ADD CONSTRAINT "${auditConstraint}" CHECK (false) NOT VALID`,
  )
  try {
    const response = await api('/members', {
      method: 'POST',
      body: {
        memberCode,
        joinedAt: '2026-12-05',
        fullName: `Audit rollback ${suffix}`,
        phone: `+7${suffix.replaceAll('-', '').slice(0, 10)}`,
      },
    })
    assert.equal(response.response.status, 500)
    assert.equal(
      await prisma.member.count({ where: { memberCode } }),
      0,
      'member insert must roll back when its audit insert fails',
    )
  } finally {
    await migrationPool.query(
      `ALTER TABLE public.audit_logs DROP CONSTRAINT "${auditConstraint}"`,
    )
  }
})

test('packages support CRUD and updates do not alter membership snapshots', async () => {
    const created = await api('/packages', {
      method: 'POST',
      body: { name: `CAP06B Package ${suffix}`, price: 39.9, durationDays: 30, benefits: 'Basic access' },
    })
    assert.equal(created.response.status, 201)
    assert.equal(created.body.data.status, 'AVAILABLE')
    const packageDetail = await api(`/packages/${created.body.data.id}`)
    assert.equal(packageDetail.response.status, 200)

    const invalid = await api('/packages', {
      method: 'POST',
      body: { name: `Invalid ${suffix}`, price: 0, durationDays: 0 },
    })
    assert.equal(invalid.response.status, 400)

    const packageMember = await api('/members', {
      method: 'POST',
      body: {
        memberCode: `PM-${suffix}`,
        joinedAt: '2026-12-05',
        fullName: `Package Snapshot Member ${suffix}`,
        phone: `+3${suffix.replaceAll('-', '').slice(0, 10)}`,
      },
    })
    assert.equal(packageMember.response.status, 201)
    const createdBy = await prisma.user.findUniqueOrThrow({ where: { username: `manager-${suffix}` } })
    const membershipId = randomUUID()
    await migrationPool.query(
      `INSERT INTO memberships
         (id, member_id, package_id, start_date, end_date, price_at_signup, status, created_by_id, updated_at)
       VALUES ($1, $2, $3, DATE '2026-12-05', DATE '2027-01-03', 39.90, 'EXPIRED', $4, now())`,
      [membershipId, packageMember.body.data.id, created.body.data.id, createdBy.id],
    )

    const updated = await api(`/packages/${created.body.data.id}`, {
      method: 'PATCH',
      body: { name: `Renamed ${suffix}`, price: 45.25 },
    })
    assert.equal(updated.response.status, 200)

    const { rows: storedMembership } = await migrationPool.query(
      `SELECT package_name_snapshot, package_price_snapshot, package_duration_days_snapshot
       FROM memberships WHERE id = $1`,
      [membershipId],
    )
    assert.equal(storedMembership[0].package_name_snapshot, created.body.data.name)
    assert.equal(Number(storedMembership[0].package_price_snapshot), 39.9)
    assert.equal(storedMembership[0].package_duration_days_snapshot, 30)

    const status = await api(`/packages/${created.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'INACTIVE' },
    })
    assert.equal(status.response.status, 200)
    assert.equal(status.body.data.status, 'INACTIVE')
    const packageSearch = await api('/packages', { query: { q: suffix.slice(0, 8), limit: 5 } })
    assert.equal(packageSearch.response.status, 200)
    assert.ok(packageSearch.body.data.items.length >= 1)

    const memberPackageRead = await api('/packages', { token: memberToken })
    assert.equal(memberPackageRead.response.status, 200)
})

test('trainers and rooms support CRUD with unique and capacity constraints', async () => {
    const trainerInput = {
      fullName: `CAP06B Trainer ${suffix}`,
      phone: `+4${suffix.replaceAll('-', '').slice(0, 10)}`,
      email: `trainer-${suffix}@example.test`,
      specialty: 'Yoga',
    }
    const trainer = await api('/trainers', { method: 'POST', body: trainerInput })
    assert.equal(trainer.response.status, 201)
    const trainerDetail = await api(`/trainers/${trainer.body.data.id}`)
    assert.equal(trainerDetail.response.status, 200)
    const trainerSearch = await api('/trainers', { query: { q: trainerInput.phone } })
    assert.equal(trainerSearch.response.status, 200)
    assert.equal(trainerSearch.body.data.items.length, 1)
    const duplicateTrainer = await api('/trainers', {
      method: 'POST',
      body: { ...trainerInput, fullName: 'Duplicate Trainer', email: undefined },
    })
    assert.equal(duplicateTrainer.response.status, 409)

    const trainerUpdate = await api(`/trainers/${trainer.body.data.id}`, {
      method: 'PATCH',
      body: { specialty: 'Strength' },
    })
    assert.equal(trainerUpdate.response.status, 200)
    const trainerStatus = await api(`/trainers/${trainer.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'INACTIVE' },
    })
    assert.equal(trainerStatus.response.status, 200)

    const roomInput = { name: `CAP06B Room ${suffix}`, capacity: 12 }
    const room = await api('/rooms', { method: 'POST', body: roomInput })
    assert.equal(room.response.status, 201)
    const roomDetail = await api(`/rooms/${room.body.data.id}`)
    assert.equal(roomDetail.response.status, 200)
    const roomSearch = await api('/rooms', { query: { q: roomInput.name } })
    assert.equal(roomSearch.response.status, 200)
    assert.equal(roomSearch.body.data.items.length, 1)
    const invalidRoom = await api('/rooms', {
      method: 'POST',
      body: { name: `Invalid Room ${suffix}`, capacity: 0 },
    })
    assert.equal(invalidRoom.response.status, 400)
    const updatedRoom = await api(`/rooms/${room.body.data.id}`, {
      method: 'PATCH',
      body: { capacity: 15 },
    })
    assert.equal(updatedRoom.response.status, 200)

    const duplicateRoom = await api('/rooms', {
      method: 'POST',
      body: { name: roomInput.name, capacity: 20 },
    })
    assert.equal(duplicateRoom.response.status, 409)
})

test('classes enforce ISO weekdays, capacity, schedule conflicts, updates, and status validation', async () => {
    const trainerInput = {
      fullName: `Schedule Trainer ${suffix}`,
      phone: `+5${suffix.replaceAll('-', '').slice(0, 10)}`,
      specialty: 'Cycling',
    }
    const trainer = await api('/trainers', { method: 'POST', body: trainerInput })
    const room = await api('/rooms', {
      method: 'POST',
      body: { name: `Schedule Room ${suffix}`, capacity: 20 },
    })
    assert.equal(trainer.response.status, 201)
    assert.equal(room.response.status, 201)

    const classInput = {
      name: `CAP06B Class ${suffix}`,
      trainerId: trainer.body.data.id,
      roomId: room.body.data.id,
      weekday: 7,
      startTime: '10:00',
      endTime: '11:00',
      capacity: 15,
    }
    const created = await api('/classes', { method: 'POST', body: classInput })
    assert.equal(created.response.status, 201)
    assert.equal(created.body.data.weekday, 7)
    assert.equal(created.body.data.startTime, '10:00:00')
    assert.equal(created.body.data.registeredCount, 0)
    const classDetail = await api(`/classes/${created.body.data.id}`)
    assert.equal(classDetail.response.status, 200)

    for (const weekday of [0, 8]) {
      const invalid = await api('/classes', {
        method: 'POST',
        body: { ...classInput, weekday, name: `Invalid ${weekday} ${suffix}` },
      })
      assert.equal(invalid.response.status, 400)
    }

    const invalidCapacity = await api('/classes', {
      method: 'POST',
      body: { ...classInput, name: `Too Large ${suffix}`, capacity: 21 },
    })
    assert.equal(invalidCapacity.response.status, 400)

    const clientCount = await api('/classes', {
      method: 'POST',
      body: { ...classInput, name: `Forged Count ${suffix}`, weekday: 6, registeredCount: 0 },
    })
    assert.equal(clientCount.response.status, 400)
    const clientCountUpdate = await api(`/classes/${created.body.data.id}`, {
      method: 'PATCH',
      body: { registeredCount: 0 },
    })
    assert.equal(clientCountUpdate.response.status, 400)

    const duplicateTrainerSchedule = await api('/classes', {
      method: 'POST',
      body: { ...classInput, name: `Trainer Conflict ${suffix}`, startTime: '10:30', endTime: '11:30' },
    })
    assert.equal(duplicateTrainerSchedule.response.status, 409)
    assert.equal(duplicateTrainerSchedule.body.error.code, 'TRAINER_SCHEDULE_CONFLICT')

    const secondTrainer = await api('/trainers', {
      method: 'POST',
      body: {
        fullName: `Other Trainer ${suffix}`,
        phone: `+6${suffix.replaceAll('-', '').slice(0, 10)}`,
        specialty: 'Pilates',
      },
    })
    const duplicateRoomSchedule = await api('/classes', {
      method: 'POST',
      body: {
        ...classInput,
        name: `Room Conflict ${suffix}`,
        trainerId: secondTrainer.body.data.id,
        startTime: '10:15',
        endTime: '11:15',
      },
    })
    assert.equal(duplicateRoomSchedule.response.status, 409)
    assert.equal(duplicateRoomSchedule.body.error.code, 'ROOM_SCHEDULE_CONFLICT')

    const adjacent = await api('/classes', {
      method: 'POST',
      body: {
        ...classInput,
        name: `Adjacent ${suffix}`,
        weekday: 7,
        startTime: '11:00',
        endTime: '12:00',
      },
    })
    assert.equal(adjacent.response.status, 201)

    const overlappingUpdate = await api(`/classes/${created.body.data.id}`, {
      method: 'PATCH',
      body: { weekday: 7, startTime: '11:30', endTime: '12:30' },
    })
    assert.equal(overlappingUpdate.response.status, 409)
    assert.equal(overlappingUpdate.body.error.code, 'TRAINER_SCHEDULE_CONFLICT')

    const validScheduleUpdate = await api(`/classes/${created.body.data.id}`, {
      method: 'PATCH',
      body: { weekday: 1, startTime: '13:00', endTime: '14:00' },
    })
    assert.equal(validScheduleUpdate.response.status, 200)
    assert.equal(validScheduleUpdate.body.data.weekday, 1)
    assert.equal(validScheduleUpdate.body.data.startTime, '13:00:00')

    const list = await api('/classes', { query: { q: suffix.slice(0, 8), page: 1, limit: 10 } })
    assert.equal(list.response.status, 200)
    assert.ok(list.body.data.items.length >= 2)

    const updated = await api(`/classes/${created.body.data.id}`, {
      method: 'PATCH',
      body: { capacity: 10 },
    })
    assert.equal(updated.response.status, 200)

    const undersizedRoom = await api(`/rooms/${room.body.data.id}`, {
      method: 'PATCH',
      body: { capacity: 9 },
    })
    assert.equal(undersizedRoom.response.status, 409)
    assert.equal(undersizedRoom.body.error.code, 'ROOM_CAPACITY_TOO_LOW')

    const status = await api(`/classes/${created.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'CLOSED' },
    })
    assert.equal(status.response.status, 200)
    assert.equal(status.body.data.status, 'CLOSED')

    const reopened = await api(`/classes/${created.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'OPEN' },
    })
    assert.equal(reopened.response.status, 200)
    const cancelled = await api(`/classes/${created.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'CANCELLED' },
    })
    assert.equal(cancelled.response.status, 200)
    const inactive = await api(`/classes/${created.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'INACTIVE' },
    })
    assert.equal(inactive.response.status, 200)
    const invalidStatus = await api(`/classes/${created.body.data.id}/status`, {
      method: 'PATCH',
      body: { status: 'ARCHIVED' },
    })
    assert.equal(invalidStatus.response.status, 400)
  })

test('audit records are written with mutations and cannot be changed', async () => {
    const audits = await prisma.auditLog.findMany({
      where: {
        userId: (await prisma.user.findUniqueOrThrow({ where: { username: `manager-${suffix}` } })).id,
        entityType: { in: ['Member', 'MembershipPackage', 'Trainer', 'Room', 'GymClass'] },
      },
      select: { action: true, entityType: true, details: true },
    })
    assert.ok(audits.length >= 10)
    assert.ok(audits.some((entry) => entry.action === 'STATUS_CHANGE'))
    assert.ok(audits.every((entry) => !JSON.stringify(entry.details).includes('test-only-password')))

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { userId: (await prisma.user.findUniqueOrThrow({ where: { username: `manager-${suffix}` } })).id },
    })
    await assert.rejects(
      prisma.auditLog.update({ where: { id: audit.id }, data: { action: 'ALTERED' } }),
    )
})
