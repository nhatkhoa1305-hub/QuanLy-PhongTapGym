const connectionString = process.env.MIGRATION_DATABASE_URL

if (!connectionString) {
  throw new Error('MIGRATION_DATABASE_URL is required for Prisma migration commands.')
}

const url = new URL(connectionString)
if (url.username !== 'qlgym_migrator') {
  throw new Error('Prisma migrations must connect as qlgym_migrator.')
}
