import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config({ path: resolve(process.cwd(), '.env') })

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.string().default('15m'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.string().default('info'),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.message}`)
}

const values = parsed.data
const databaseUrl = new URL(values.DATABASE_URL)
if (databaseUrl.username !== 'qlgym_runtime') {
  throw new Error('DATABASE_URL must authenticate as qlgym_runtime.')
}

if (values.NODE_ENV === 'production') {
  if (!values.JWT_SECRET || values.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters in production.')
  }
}

export const env = {
  ...values,
  JWT_SECRET: values.JWT_SECRET || randomBytes(32).toString('hex'),
  CORS_ORIGINS: values.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean),
}
