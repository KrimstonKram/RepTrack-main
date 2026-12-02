import assert from 'node:assert/strict'
import test from 'node:test'
import { isReservedEmailDomain, validateAccountEmail } from '../src/email-utils.js'
import { assertSafeTestDatabase } from '../src/db-safety.js'

test('test mode requires an explicitly named isolated test database', () => {
  assert.throws(
    () => assertSafeTestDatabase({ NODE_ENV: 'test', DB_NAME: 'reptrack' }),
    /dedicated REPTRACK_TEST_DB_NAME/,
  )
  assert.throws(
    () => assertSafeTestDatabase({ NODE_ENV: 'test', DB_NAME: 'reptrack_test' }),
    /dedicated REPTRACK_TEST_DB_NAME/,
  )
  assert.doesNotThrow(() => assertSafeTestDatabase({
    NODE_ENV: 'test',
    DB_NAME: 'reptrack_test',
    REPTRACK_TEST_DB_NAME: 'reptrack_test',
  }))
  assert.doesNotThrow(() => assertSafeTestDatabase({ NODE_ENV: 'development', DB_NAME: 'reptrack' }))
})

test('registration rejects reserved example and test email domains only', () => {
  for (const email of [
    'workout-api-check@example.test',
    'api-check@subdomain.example',
    'api-check@example.com',
    'api-check@sub.example.org',
    'api-check@localhost',
    'api-check@example.invalid',
  ]) {
    assert.equal(isReservedEmailDomain(email), true, email)
  }

  for (const email of ['lifter@example.com.au', 'member@gmail.com', 'user@my-test-domain.com']) {
    assert.equal(isReservedEmailDomain(email), false, email)
    assert.equal(validateAccountEmail(email), null, email)
  }

  assert.match(validateAccountEmail('api-check@example.test'), /non-reserved email domain/)
  assert.equal(validateAccountEmail('not-an-email'), 'Enter a valid email address.')
})
