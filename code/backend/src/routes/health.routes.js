import { Router } from 'express'
import { prisma } from '../lib/prisma.js'

export const healthRouter = Router()

healthRouter.get('/', (_req, res) => {
  res.json({ data: { status: 'ok', timestamp: new Date().toISOString() } })
})

healthRouter.get('/ready', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ data: { status: 'ready', database: 'connected' } })
  } catch (error) {
    req.log.warn({ name: error.name, code: error.code }, 'Database readiness check failed')
    res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Database chưa sẵn sàng.' } })
  }
})
