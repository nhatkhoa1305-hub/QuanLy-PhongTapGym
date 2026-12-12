import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import express from 'express'
import helmet from 'helmet'
import pinoHttp from 'pino-http'
import { env } from './config/env.js'
import { logger } from './config/logger.js'
import { errorHandler, notFoundHandler } from './middleware/error-handler.js'
import { authRouter } from './routes/auth.routes.js'
import { healthRouter } from './routes/health.routes.js'
import { masterDataRouter } from './routes/master-data.routes.js'
import { AppError } from './utils/app-error.js'

export const app = express()

app.disable('x-powered-by')
app.use(pinoHttp({
  logger,
  serializers: {
    req(req) {
      return {
        id: req.id,
        method: req.method,
        url: req.url.split('?')[0],
        remoteAddress: req.remoteAddress,
      }
    },
    res(res) {
      return { statusCode: res.statusCode }
    },
  },
}))
app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    if (!origin || env.CORS_ORIGINS.includes(origin)) return callback(null, true)
    return callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'Origin không được phép truy cập API.'))
  },
}))
app.use(express.json({ limit: '1mb' }))

app.use('/api/v1/health', healthRouter)
app.use('/api/v1/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}))
app.use('/api/v1/auth', authRouter)
app.use('/api/v1', masterDataRouter)

app.use(notFoundHandler)
app.use(errorHandler)
