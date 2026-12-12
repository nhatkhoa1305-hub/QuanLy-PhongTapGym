import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { prisma } from '../lib/prisma.js'
import { AppError } from '../utils/app-error.js'

export async function authenticate(req, _res, next) {
  const authorization = req.get('authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Đăng nhập để tiếp tục.'))
  }

  let payload
  try {
    payload = jwt.verify(authorization.slice(7), env.JWT_SECRET)
  } catch {
    return next(new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'))
  }

  if (typeof payload !== 'object' || typeof payload.sub !== 'string') {
    return next(new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'))
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, status: true },
  })

  if (!user || user.status !== 'ACTIVE') {
    return next(new AppError(401, 'UNAUTHORIZED', 'Tài khoản không còn hoạt động.'))
  }

  req.auth = { userId: user.id, role: user.role }
  return next()
}

export function requireRoles(...roles) {
  return (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.'))
    }
    return next()
  }
}
