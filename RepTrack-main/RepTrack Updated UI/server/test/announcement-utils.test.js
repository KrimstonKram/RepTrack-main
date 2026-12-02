import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeAnnouncement } from '../src/announcement-utils.js'

const now = Date.UTC(2026, 11, 2, 12)
const validAnnouncement = {
  title: '  Winter update  ',
  message: '  New training plans are available.\nCheck the library.  ',
  type: 'system_update',
  status: 'published',
  publishAt: null,
  image: null,
}

test('announcement input is normalized and publication mode follows its date', () => {
  assert.deepEqual(normalizeAnnouncement(validAnnouncement, now), {
    announcement: {
      title: 'Winter update',
      message: 'New training plans are available.\nCheck the library.',
      type: 'system_update',
      status: 'published',
      publishAt: null,
      image: null,
    },
  })

  assert.equal(normalizeAnnouncement({
    ...validAnnouncement,
    publishAt: now + 1000,
  }, now).announcement.status, 'scheduled')

  assert.equal(normalizeAnnouncement({
    ...validAnnouncement,
    status: 'draft',
    publishAt: now + 1000,
  }, now).announcement.status, 'draft')
})

test('announcement input rejects invalid types, dates, and empty or oversized content', () => {
  assert.match(normalizeAnnouncement({ ...validAnnouncement, type: 'other' }, now).error, /type/)
  assert.match(normalizeAnnouncement({ ...validAnnouncement, publishAt: 'tomorrow' }, now).error, /date/)
  assert.match(normalizeAnnouncement({
    ...validAnnouncement,
    publishAt: Date.UTC(2026, 11, 2, 7, 59),
    timezoneOffsetMinutes: 480,
    publishAtTimezoneOffsetMinutes: 480,
  }, now).error, /before the current local day/)
  assert.match(normalizeAnnouncement({
    ...validAnnouncement,
    publishAt: now + 1000,
    timezoneOffsetMinutes: 900,
  }, now).error, /valid timezone/)
  assert.equal(normalizeAnnouncement({
    ...validAnnouncement,
    publishAt: Date.UTC(2026, 11, 2, 8, 1),
    timezoneOffsetMinutes: 480,
    publishAtTimezoneOffsetMinutes: 480,
  }, now).announcement.status, 'published')
  assert.match(normalizeAnnouncement({ ...validAnnouncement, title: '  ' }, now).error, /title/)
  assert.match(normalizeAnnouncement({ ...validAnnouncement, message: 'x'.repeat(10001) }, now).error, /message/)
  assert.match(normalizeAnnouncement({ ...validAnnouncement, image: 'http://example.test/image.png' }, now).error, /HTTPS/)
  assert.match(normalizeAnnouncement(null, now).error, /details/)
})

test('announcement images accept supported HTTPS URLs and verify uploaded image data', () => {
  const imageData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const oversizedBuffer = Buffer.alloc(512 * 1024 + 1)
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(oversizedBuffer)
  const oversizedImage = `data:image/png;base64,${oversizedBuffer.toString('base64')}`
  assert.equal(normalizeAnnouncement({ ...validAnnouncement, image: 'https://example.test/image.png' }, now).announcement.image, 'https://example.test/image.png')
  assert.equal(normalizeAnnouncement({ ...validAnnouncement, image: imageData }, now).announcement.image, imageData)
  assert.equal(normalizeAnnouncement({ ...validAnnouncement, image: null }, now).announcement.image, null)
  assert.match(normalizeAnnouncement({ ...validAnnouncement, image: 'data:image/png;base64,SGVsbG8=' }, now).error, /format/)
  assert.match(normalizeAnnouncement({ ...validAnnouncement, image: oversizedImage }, now).error, /512 KB/)
})
