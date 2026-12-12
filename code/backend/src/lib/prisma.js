import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.ts'
import { logger } from '../config/logger.js'
import { env } from '../config/env.js'

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL })

export const prisma = new PrismaClient({
  adapter,
  log: [
    { emit: 'event', level: 'error' },
    { emit: 'event', level: 'warn' },
  ],
})

prisma.$on('error', (event) => logger.error({ target: event.target }, 'Prisma client error'))
prisma.$on('warn', (event) => logger.warn({ target: event.target }, 'Prisma client warning'))
