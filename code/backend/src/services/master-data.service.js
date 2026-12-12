import { prisma } from '../lib/prisma.js'
import { AppError } from '../utils/app-error.js'

const memberSelect = {
  id: true,
  memberCode: true,
  joinedAt: true,
  fullName: true,
  phone: true,
  email: true,
  birthDate: true,
  gender: true,
  address: true,
  status: true,
  createdAt: true,
  updatedAt: true,
}

const packageSelect = {
  id: true,
  name: true,
  price: true,
  durationDays: true,
  benefits: true,
  status: true,
  createdAt: true,
  updatedAt: true,
}

const trainerSelect = {
  id: true,
  fullName: true,
  phone: true,
  email: true,
  specialty: true,
  status: true,
  createdAt: true,
  updatedAt: true,
}

const roomSelect = {
  id: true,
  name: true,
  capacity: true,
  createdAt: true,
  updatedAt: true,
}

const classSelect = {
  id: true,
  name: true,
  description: true,
  trainerId: true,
  roomId: true,
  weekday: true,
  startTime: true,
  endTime: true,
  capacity: true,
  registeredCount: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  trainer: { select: { id: true, fullName: true } },
  room: { select: { id: true, name: true, capacity: true } },
}

function dateValue(value) {
  return value == null ? value : new Date(`${value}T00:00:00.000Z`)
}

function timeValue(value) {
  return new Date(`1970-01-01T${value}.000Z`)
}

function serializeClass(gymClass) {
  return {
    ...gymClass,
    startTime: gymClass.startTime.toISOString().slice(11, 19),
    endTime: gymClass.endTime.toISOString().slice(11, 19),
  }
}

function serializeMember(member) {
  return {
    ...member,
    joinedAt: member.joinedAt.toISOString().slice(0, 10),
    birthDate: member.birthDate?.toISOString().slice(0, 10) ?? null,
  }
}

function pageResult(items, total, { page, limit }) {
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  }
}

async function writeAudit(tx, actorId, action, entityType, entityId, details) {
  await tx.auditLog.create({
    data: {
      userId: actorId,
      action,
      entityType,
      entityId,
      details,
    },
  })
}

function auditKeys(data) {
  return Object.keys(data).sort()
}

async function listModel(model, select, where, query, map = (item) => item) {
  const { page, limit } = query
  const skip = (page - 1) * limit
  const [total, items] = await prisma.$transaction([
    model.count({ where }),
    model.findMany({
      where,
      select,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
  ])
  return pageResult(items.map(map), total, query)
}

async function getModel(model, select, id, entityName, map = (item) => item) {
  const item = await model.findUnique({ where: { id }, select })
  if (!item) throw new AppError(404, `${entityName.toUpperCase()}_NOT_FOUND`, `Không tìm thấy ${entityName}.`)
  return map(item)
}

function createCrudResource({ modelName, select, entityName, fields, statusValues, searchable, map = (item) => item }) {
  const getModelRef = (client) => client[modelName]

  return {
    async list(query) {
      const where = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.q ? {
          OR: searchable.map((field) => ({
            [field]: { contains: query.q, mode: 'insensitive' },
          })),
        } : {}),
      }
      return listModel(prisma[modelName], select, where, query, map)
    },
    get(id) {
      return getModel(prisma[modelName], select, id, entityName, map)
    },
    async create(input, actorId) {
      return prisma.$transaction(async (tx) => {
        const data = Object.fromEntries(fields.filter((field) => input[field] !== undefined).map((field) => [field, input[field]]))
        if (data.joinedAt !== undefined) data.joinedAt = dateValue(data.joinedAt)
        if (data.birthDate !== undefined) data.birthDate = dateValue(data.birthDate)
        const item = await getModelRef(tx).create({ data, select })
        await writeAudit(tx, actorId, 'CREATE', entityName, item.id, { fields: auditKeys(data) })
        return map(item)
      })
    },
    async update(id, input, actorId) {
      return prisma.$transaction(async (tx) => {
        const data = Object.fromEntries(fields.filter((field) => input[field] !== undefined).map((field) => [field, input[field]]))
        if (data.joinedAt !== undefined) data.joinedAt = dateValue(data.joinedAt)
        if (data.birthDate !== undefined) data.birthDate = dateValue(data.birthDate)
        const item = await getModelRef(tx).update({ where: { id }, data, select })
        await writeAudit(tx, actorId, 'UPDATE', entityName, item.id, { fields: auditKeys(data) })
        return map(item)
      })
    },
    async setStatus(id, status, actorId) {
      if (!statusValues.includes(status)) {
        throw new AppError(400, 'INVALID_STATUS', 'Trạng thái không hợp lệ.')
      }
      return prisma.$transaction(async (tx) => {
        const item = await getModelRef(tx).update({
          where: { id },
          data: { status },
          select,
        })
        await writeAudit(tx, actorId, 'STATUS_CHANGE', entityName, item.id, { status })
        return map(item)
      })
    },
  }
}

const memberResource = createCrudResource({
  modelName: 'member',
  select: memberSelect,
  entityName: 'Member',
  fields: ['memberCode', 'joinedAt', 'fullName', 'phone', 'email', 'birthDate', 'gender', 'address'],
  statusValues: ['ACTIVE', 'INACTIVE'],
  searchable: ['fullName', 'memberCode', 'phone'],
  map: serializeMember,
})

const packageResource = createCrudResource({
  modelName: 'membershipPackage',
  select: packageSelect,
  entityName: 'MembershipPackage',
  fields: ['name', 'price', 'durationDays', 'benefits'],
  statusValues: ['AVAILABLE', 'INACTIVE'],
  searchable: ['name'],
})

const trainerResource = createCrudResource({
  modelName: 'trainer',
  select: trainerSelect,
  entityName: 'Trainer',
  fields: ['fullName', 'phone', 'email', 'specialty'],
  statusValues: ['ACTIVE', 'INACTIVE'],
  searchable: ['fullName', 'phone', 'email', 'specialty'],
})

const roomResource = {
  ...createCrudResource({
    modelName: 'room',
    select: roomSelect,
    entityName: 'Room',
    fields: ['name', 'capacity'],
    statusValues: [],
    searchable: ['name'],
  }),
  async update(id, input, actorId) {
    return prisma.$transaction(async (tx) => {
      const current = await tx.room.findUnique({
        where: { id },
        select: { id: true, capacity: true },
      })
      if (!current) throw new AppError(404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng.')
      if (input.capacity !== undefined && input.capacity < current.capacity) {
        const assignedClass = await tx.gymClass.findFirst({
          where: { roomId: id, capacity: { gt: input.capacity } },
          select: { id: true },
        })
        if (assignedClass) {
          throw new AppError(409, 'ROOM_CAPACITY_TOO_LOW', 'Sức chứa phòng không thể thấp hơn sức chứa lớp đang được phân công.')
        }
      }
      const item = await tx.room.update({ where: { id }, data: input, select: roomSelect })
      await writeAudit(tx, actorId, 'UPDATE', 'Room', id, { fields: auditKeys(input) })
      return item
    })
  },
}

function classWhere(query) {
  return {
    ...(query.status ? { status: query.status } : {}),
    ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
  }
}

const gymClassResource = {
  async list(query) {
    return listModel(prisma.gymClass, classSelect, classWhere(query), query, serializeClass)
  },
  get(id) {
    return getModel(prisma.gymClass, classSelect, id, 'class', serializeClass)
  },
  async assertValidSchedule(tx, value, excludeId) {
    const [trainer, room] = await Promise.all([
      tx.trainer.findUnique({ where: { id: value.trainerId }, select: { id: true, status: true } }),
      tx.room.findUnique({ where: { id: value.roomId }, select: { id: true, capacity: true } }),
    ])
    if (!trainer) throw new AppError(404, 'TRAINER_NOT_FOUND', 'Không tìm thấy huấn luyện viên.')
    if (trainer.status !== 'ACTIVE') throw new AppError(409, 'TRAINER_INACTIVE', 'Huấn luyện viên đã ngừng hoạt động.')
    if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng.')
    if (value.capacity > room.capacity) {
      throw new AppError(400, 'CLASS_CAPACITY_EXCEEDS_ROOM', 'Sức chứa lớp không được vượt sức chứa phòng.')
    }

    const startTime = timeValue(value.startTime)
    const endTime = timeValue(value.endTime)
    const conflict = await tx.gymClass.findFirst({
      where: {
        weekday: value.weekday,
        status: { notIn: ['CANCELLED', 'INACTIVE'] },
        ...(excludeId ? { id: { not: excludeId } } : {}),
        startTime: { lt: endTime },
        endTime: { gt: startTime },
        OR: [{ trainerId: value.trainerId }, { roomId: value.roomId }],
      },
      select: { trainerId: true, roomId: true },
    })
    if (conflict?.trainerId === value.trainerId) {
      throw new AppError(409, 'TRAINER_SCHEDULE_CONFLICT', 'Huấn luyện viên đã có lớp trong khoảng thời gian này.')
    }
    if (conflict?.roomId === value.roomId) {
      throw new AppError(409, 'ROOM_SCHEDULE_CONFLICT', 'Phòng đã được sử dụng trong khoảng thời gian này.')
    }
    return { startTime, endTime }
  },
  async create(input, actorId) {
    return prisma.$transaction(async (tx) => {
      const schedule = await this.assertValidSchedule(tx, input)
      const data = {
        ...input,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
      }
      const item = await tx.gymClass.create({ data, select: classSelect })
      await writeAudit(tx, actorId, 'CREATE', 'GymClass', item.id, { fields: auditKeys(input) })
      return serializeClass(item)
    })
  },
  async update(id, input, actorId) {
    return prisma.$transaction(async (tx) => {
      const current = await tx.gymClass.findUnique({ where: { id }, select: classSelect })
      if (!current) throw new AppError(404, 'CLASS_NOT_FOUND', 'Không tìm thấy lớp học.')
      const merged = {
        name: input.name ?? current.name,
        description: input.description === undefined ? current.description : input.description,
        trainerId: input.trainerId ?? current.trainerId,
        roomId: input.roomId ?? current.roomId,
        weekday: input.weekday ?? current.weekday,
        startTime: input.startTime ?? current.startTime.toISOString().slice(11, 19),
        endTime: input.endTime ?? current.endTime.toISOString().slice(11, 19),
        capacity: input.capacity ?? current.capacity,
      }
      if (merged.startTime >= merged.endTime) {
        throw new AppError(400, 'INVALID_TIME_RANGE', 'Giờ bắt đầu phải sớm hơn giờ kết thúc.')
      }
      const scheduleFields = ['trainerId', 'roomId', 'weekday', 'startTime', 'endTime', 'capacity']
      if (scheduleFields.some((field) => input[field] !== undefined)) {
        await this.assertValidSchedule(tx, merged, id)
      }
      const data = Object.fromEntries(Object.entries(input).map(([field, value]) => [
        field,
        field === 'startTime' || field === 'endTime' ? timeValue(value) : value,
      ]))
      const item = await tx.gymClass.update({ where: { id }, data, select: classSelect })
      await writeAudit(tx, actorId, 'UPDATE', 'GymClass', id, { fields: auditKeys(input) })
      return serializeClass(item)
    })
  },
  async setStatus(id, status, actorId) {
    return prisma.$transaction(async (tx) => {
      const current = await tx.gymClass.findUnique({ where: { id }, select: classSelect })
      if (!current) throw new AppError(404, 'CLASS_NOT_FOUND', 'Không tìm thấy lớp học.')
      if (status === 'OPEN') {
        await this.assertValidSchedule(tx, {
          trainerId: current.trainerId,
          roomId: current.roomId,
          weekday: current.weekday,
          startTime: current.startTime.toISOString().slice(11, 19),
          endTime: current.endTime.toISOString().slice(11, 19),
          capacity: current.capacity,
        }, id)
      }
      const item = await tx.gymClass.update({ where: { id }, data: { status }, select: classSelect })
      await writeAudit(tx, actorId, 'STATUS_CHANGE', 'GymClass', id, { status })
      return serializeClass(item)
    })
  },
}

export const masterData = {
  members: memberResource,
  packages: packageResource,
  trainers: trainerResource,
  rooms: roomResource,
  classes: gymClassResource,
}
