import bcrypt from 'bcryptjs'
import { prisma } from '../src/lib/prisma.js'

try {
  const username = process.env.SEED_ADMIN_USERNAME?.trim()
  const password = process.env.SEED_ADMIN_PASSWORD

  if (!username || !password) {
    console.info('Bootstrap manager skipped: set SEED_ADMIN_USERNAME and SEED_ADMIN_PASSWORD to create it.')
  } else if (password.length < 12) {
    throw new Error('SEED_ADMIN_PASSWORD must contain at least 12 characters.')
  } else {
    const passwordHash = await bcrypt.hash(password, 12)
    await prisma.user.upsert({
      where: { username },
      update: { passwordHash, status: 'ACTIVE' },
      create: {
        username,
        passwordHash,
        fullName: 'Gym Manager',
        role: 'MANAGER',
      },
    })
    console.info(`Bootstrap manager '${username}' is ready.`)
  }
} finally {
  await prisma.$disconnect()
}
