import { Router } from 'express'
import { z } from 'zod'
import { currentUser, login } from '../controllers/auth.controller.js'
import { authenticate } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'

export const authRouter = Router()

const loginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
})

authRouter.post('/login', validate(loginSchema), login)
authRouter.get('/me', authenticate, currentUser)
