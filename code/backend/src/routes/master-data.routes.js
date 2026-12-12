import { Router } from 'express'
import { masterDataControllers } from '../controllers/master-data.controller.js'
import { authenticate, requireRoles } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import {
  classCreateSchema,
  classListQuerySchema,
  classStatusSchema,
  classUpdateSchema,
  idParamsSchema,
  memberCreateSchema,
  memberListQuerySchema,
  memberStatusSchema,
  memberUpdateSchema,
  packageCreateSchema,
  packageListQuerySchema,
  packageStatusSchema,
  packageUpdateSchema,
  roomCreateSchema,
  roomListQuerySchema,
  roomUpdateSchema,
  trainerCreateSchema,
  trainerListQuerySchema,
  trainerStatusSchema,
  trainerUpdateSchema,
} from '../schemas/master-data.schema.js'

export const masterDataRouter = Router()

const manager = [authenticate, requireRoles('MANAGER')]
const memberReaders = [authenticate, requireRoles('MANAGER', 'RECEPTIONIST')]
const staffReaders = [authenticate, requireRoles('MANAGER', 'RECEPTIONIST')]
const catalogReaders = [authenticate, requireRoles('MANAGER', 'RECEPTIONIST', 'TRAINER', 'MEMBER')]

function registerResource({
  path,
  key,
  readers,
  querySchema,
  createSchema,
  updateSchema,
  statusSchema,
}) {
  masterDataRouter.get(path, ...readers, validate(querySchema, 'query'), masterDataControllers.list(key))
  masterDataRouter.get(
    `${path}/:id`,
    ...readers,
    validate(idParamsSchema, 'params'),
    masterDataControllers.get(key),
  )
  masterDataRouter.post(
    path,
    ...manager,
    validate(createSchema),
    masterDataControllers.create(key),
  )
  if (statusSchema) {
    masterDataRouter.patch(
      `${path}/:id/status`,
      ...manager,
      validate(idParamsSchema, 'params'),
      validate(statusSchema),
      masterDataControllers.setStatus(key),
    )
  }
  masterDataRouter.patch(
    `${path}/:id`,
    ...manager,
    validate(idParamsSchema, 'params'),
    validate(updateSchema),
    masterDataControllers.update(key),
  )
}

registerResource({
  path: '/members',
  key: 'members',
  readers: memberReaders,
  querySchema: memberListQuerySchema,
  createSchema: memberCreateSchema,
  updateSchema: memberUpdateSchema,
  statusSchema: memberStatusSchema,
})

registerResource({
  path: '/packages',
  key: 'packages',
  readers: catalogReaders,
  querySchema: packageListQuerySchema,
  createSchema: packageCreateSchema,
  updateSchema: packageUpdateSchema,
  statusSchema: packageStatusSchema,
})

registerResource({
  path: '/trainers',
  key: 'trainers',
  readers: staffReaders,
  querySchema: trainerListQuerySchema,
  createSchema: trainerCreateSchema,
  updateSchema: trainerUpdateSchema,
  statusSchema: trainerStatusSchema,
})

registerResource({
  path: '/rooms',
  key: 'rooms',
  readers: catalogReaders,
  querySchema: roomListQuerySchema,
  createSchema: roomCreateSchema,
  updateSchema: roomUpdateSchema,
})

registerResource({
  path: '/classes',
  key: 'classes',
  readers: catalogReaders,
  querySchema: classListQuerySchema,
  createSchema: classCreateSchema,
  updateSchema: classUpdateSchema,
  statusSchema: classStatusSchema,
})
