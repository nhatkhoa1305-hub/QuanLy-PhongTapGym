import { app } from './app.js'
import { env } from './config/env.js'
import { logger } from './config/logger.js'
import { prisma } from './lib/prisma.js'

const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info({ port: env.PORT, environment: env.NODE_ENV }, 'QLGym API listening')
  if (env.NODE_ENV === 'development' && !process.env.JWT_SECRET) {
    logger.warn('JWT_SECRET is unset; a temporary key is being used for this process.')
  }
})

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down API')
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'HTTP server shutdown failed')
      process.exitCode = 1
    }
    await prisma.$disconnect()
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
