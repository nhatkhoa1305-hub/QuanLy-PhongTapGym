import { Prisma } from '../generated/prisma/client.ts'
import { ZodError } from 'zod'
import { AppError } from '../utils/app-error.js'

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `Không tìm thấy đường dẫn ${req.method} ${req.path}.`))
}

export function errorHandler(error, req, res, _next) {
  let status = error instanceof AppError ? error.status : 500
  let code = error instanceof AppError ? error.code : 'INTERNAL_SERVER_ERROR'
  let message = error instanceof AppError ? error.message : 'Đã xảy ra lỗi máy chủ.'
  let details = error instanceof AppError ? error.details : undefined

  if (error instanceof ZodError) {
    status = 400
    code = 'VALIDATION_ERROR'
    message = 'Dữ liệu yêu cầu không hợp lệ.'
    details = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }))
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    status = 409
    code = 'DUPLICATE_RESOURCE'
    message = 'Giá trị bị trùng với dữ liệu hiện có.'
    details = undefined
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2003', 'P2014'].includes(error.code)) {
    status = 409
    code = 'RESOURCE_IN_USE'
    message = 'Không thể thay đổi dữ liệu đang được sử dụng.'
    details = undefined
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    status = 404
    code = 'RESOURCE_NOT_FOUND'
    message = 'Không tìm thấy dữ liệu yêu cầu.'
    details = undefined
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2004') {
    status = 409
    code = 'CONSTRAINT_VIOLATION'
    message = 'Thao tác vi phạm ràng buộc dữ liệu.'
    details = undefined
    const databaseError = String(error.meta?.database_error ?? '')
    if (databaseError.includes('gym_classes_trainer_schedule_excl')) {
      code = 'TRAINER_SCHEDULE_CONFLICT'
      message = 'Huấn luyện viên đã có lớp trong khoảng thời gian này.'
    } else if (databaseError.includes('gym_classes_room_schedule_excl')) {
      code = 'ROOM_SCHEDULE_CONFLICT'
      message = 'Phòng đã được sử dụng trong khoảng thời gian này.'
    } else if (databaseError.includes('Room capacity cannot be lower')) {
      code = 'ROOM_CAPACITY_TOO_LOW'
      message = 'Sức chứa phòng không thể thấp hơn sức chứa lớp đang được phân công.'
    } else if (databaseError.includes('Class capacity cannot exceed room capacity')) {
      code = 'CLASS_CAPACITY_EXCEEDS_ROOM'
      message = 'Sức chứa lớp không được vượt sức chứa phòng.'
    }
  } else if (error instanceof SyntaxError && 'body' in error) {
    status = 400
    code = 'INVALID_JSON'
    message = 'Nội dung JSON không hợp lệ.'
  }

  if (status >= 500) {
    req.log?.error({ name: error.name, code: error.code }, 'Request failed')
  }

  res.status(status).json({
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
    },
  })
}
