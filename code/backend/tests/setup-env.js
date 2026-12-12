if (
  !process.env.CAP06A_TEST_DATABASE_URL
  || !process.env.CAP06B_TEST_DATABASE_URL
  || process.env.DATABASE_URL !== process.env.CAP06B_TEST_DATABASE_URL
  || !process.env.CAP_TEST_ISOLATION_MARKER
) {
  throw new Error('Run integration tests with npm test to provision an isolated PostgreSQL container.')
}
