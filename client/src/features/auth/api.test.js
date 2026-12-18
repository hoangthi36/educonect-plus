import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apiRequest } from './api.js'

test('An HTML fallback or permission error cannot supply public records', async t => {
  for (const status of [200, 401, 403, 503]) {
    t.mock.method(globalThis, 'fetch', async () => new Response('<html>', { status }))
    await assert.rejects(apiRequest('/api/tutors'), e => e.status === status)
    t.mock.restoreAll()
  }
})
