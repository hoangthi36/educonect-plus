import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readGmail } from '../src/config/env.js'
import { createGmailDelivery } from '../src/services/gmail.js'

test('Gmail config accepts an app password with spaces, validates pairs, and never echoes secrets in errors', () => {
  assert.equal(readGmail({}), null)
  const config = readGmail({ GMAIL_USER: ' Sender@Gmail.com ', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' })
  assert.deepEqual(config, { user: 'sender@gmail.com', appPassword: 'abcdefghijklmnop' })
  for (const env of [
    { GMAIL_USER: 'sender@gmail.com' },
    { GMAIL_APP_PASSWORD: 'abcdefghijklmnop' },
    { GMAIL_USER: 'invalid', GMAIL_APP_PASSWORD: 'abcdefghijklmnop' },
    { GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'normal-password-secret' },
  ]) {
    assert.throws(() => readGmail(env), error => !error.message.includes('normal-password-secret'))
  }
})

test('Gmail adapter sends OTP and recovery mail from the authenticated address and handles SMTP rejection', async () => {
  assert.equal(createGmailDelivery(null), null)
  const messages = []
  let accept = true
  const delivery = createGmailDelivery({ user: 'sender@gmail.com', appPassword: 'abcdefghijklmnop' }, {
    transport: {
      sendMail: async message => { messages.push(message); return accept ? { accepted: ['recipient@example.test'] } : { accepted: [], rejected: ['recipient@example.test'] } },
      verify: async () => true,
    },
  })
  await delivery.deliverOtp('recipient@example.test', '012345')
  await delivery.deliverReset('recipient@example.test', 'https://educonect.example/recovery#fixture')
  assert.deepEqual(messages[0].from, { name: 'Educonnect+', address: 'sender@gmail.com' })
  assert.deepEqual(messages[0].to, { address: 'recipient@example.test' })
  assert.match(messages[0].text, /012345/)
  assert.match(messages[0].text, /10 phút/)
  assert.match(messages[1].text, /https:\/\/educonect.example\/recovery#fixture/)
  assert.equal(await delivery.verify(), true)
  accept = false
  await assert.rejects(delivery.deliverOtp('recipient@example.test', '012345'), /rejected delivery/)
})
