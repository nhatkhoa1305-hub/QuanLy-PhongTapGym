import { authenticateUser } from '../services/auth.service.js'
import { prisma } from '../lib/prisma.js'
import { AppError } from '../utils/app-error.js'

export async function login(req, res) {
  const result = await authenticateUser(req.body)
  res.status(200).json({ data: result })
}

export async function currentUser(req, res, next) {
  const user = await prisma.user.findUnique({
    where: { id: req.auth.userId },
    select: { id: true, username: true, fullName: true, role: true, status: true },
  })

  if (!user || user.status !== 'ACTIVE') {
    return next(new AppError(401, 'UNAUTHORIZED', 'Tài khoản không còn hoạt động.'))
  }

  return res.json({ data: { user } })
}
