import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'

const { app } = await import('../src/app.js')

let server
let baseUrl

before(async () => {
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
})

test('health endpoint reports API liveness without requiring database access', async () => {
  const response = await fetch(`${baseUrl}/api/v1/health`)
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.data.status, 'ok')
  assert.ok(body.data.timestamp)
})

test('unknown routes return the standard API error shape', async () => {
  const response = await fetch(`${baseUrl}/api/v1/missing`)
  const body = await response.json()

  assert.equal(response.status, 404)
  assert.equal(body.error.code, 'NOT_FOUND')
})
