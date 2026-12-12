import { z } from 'zod'

const uuid = z.string().uuid()
const trimmed = (maximum) => z.string().trim().min(1).max(maximum)
const optionalEmail = z.union([z.string().trim().email().max(255), z.literal(''), z.null()])
  .optional()
  .transform((value) => value === '' ? null : value)

const businessDate = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải theo định dạng YYYY-MM-DD.')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, 'Ngày không hợp lệ.')

export const idParamsSchema = z.object({ id: uuid }).strict()

function listQuery(statuses) {
  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().trim().max(120).optional(),
    status: statuses.optional(),
  }).strict()
}

export const memberListQuerySchema = listQuery(z.enum(['ACTIVE', 'INACTIVE']))
export const packageListQuerySchema = listQuery(z.enum(['AVAILABLE', 'INACTIVE']))
export const trainerListQuerySchema = listQuery(z.enum(['ACTIVE', 'INACTIVE']))
export const roomListQuerySchema = listQuery(z.never())
export const classListQuerySchema = listQuery(z.enum(['OPEN', 'CLOSED', 'CANCELLED', 'INACTIVE']))

export const memberCreateSchema = z.object({
  memberCode: trimmed(50),
  joinedAt: businessDate,
  fullName: trimmed(150),
  phone: trimmed(20),
  email: optionalEmail,
  birthDate: businessDate.nullable().optional(),
  gender: z.string().trim().max(20).nullable().optional(),
  address: z.string().trim().max(255).nullable().optional(),
}).strict()

export const memberUpdateSchema = memberCreateSchema.partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật.')

export const memberStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
}).strict()

const money = z.number()
  .positive()
  .max(9_999_999_999.99)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, 'Giá chỉ được có tối đa 2 chữ số thập phân.')

export const packageCreateSchema = z.object({
  name: trimmed(120),
  price: money,
  durationDays: z.number().int().positive(),
  benefits: z.string().nullable().optional(),
}).strict()

export const packageUpdateSchema = packageCreateSchema.partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật.')

export const packageStatusSchema = z.object({
  status: z.enum(['AVAILABLE', 'INACTIVE']),
}).strict()

export const trainerCreateSchema = z.object({
  fullName: trimmed(150),
  phone: trimmed(20),
  email: optionalEmail,
  specialty: trimmed(150),
}).strict()

export const trainerUpdateSchema = trainerCreateSchema.partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật.')

export const trainerStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
}).strict()

export const roomCreateSchema = z.object({
  name: trimmed(100),
  capacity: z.number().int().positive(),
}).strict()

export const roomUpdateSchema = roomCreateSchema.partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật.')

const timeOfDay = z.string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, 'Giờ phải theo định dạng HH:mm hoặc HH:mm:ss.')
  .transform((value) => value.length === 5 ? `${value}:00` : value)

const classFields = {
  name: trimmed(120),
  description: z.string().nullable().optional(),
  trainerId: uuid,
  roomId: uuid,
  weekday: z.number().int().min(1).max(7),
  startTime: timeOfDay,
  endTime: timeOfDay,
  capacity: z.number().int().positive(),
}

function validateTimeRange(data) {
  if (data.startTime && data.endTime && data.startTime >= data.endTime) {
    return false
  }
  return true
}

export const classCreateSchema = z.object(classFields)
  .strict()
  .refine(validateTimeRange, {
    message: 'Giờ bắt đầu phải sớm hơn giờ kết thúc.',
    path: ['endTime'],
  })

export const classUpdateSchema = z.object(classFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật.')
  .refine(validateTimeRange, {
    message: 'Giờ bắt đầu phải sớm hơn giờ kết thúc.',
    path: ['endTime'],
  })

export const classStatusSchema = z.object({
  status: z.enum(['OPEN', 'CLOSED', 'CANCELLED', 'INACTIVE']),
}).strict()
