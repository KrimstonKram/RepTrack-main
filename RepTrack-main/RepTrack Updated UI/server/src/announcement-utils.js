import { normalizeImage } from './image-utils.js'

const announcementTypes = new Set([
  'general',
  'important',
  'maintenance',
  'new_feature',
  'system_update',
])

function cleanText(value) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
}

function localDate(timestamp, timezoneOffsetMinutes) {
  const date = new Date(timestamp - timezoneOffsetMinutes * 60000)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function normalizeAnnouncement(input, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Provide valid announcement details.' }
  }

  const title = typeof input.title === 'string'
    ? cleanText(input.title).replace(/\s+/g, ' ')
    : ''
  const message = typeof input.message === 'string' ? cleanText(input.message) : ''
  const type = input.type
  const requestedStatus = input.status
  const normalizedImage = normalizeImage(input.image, 'Announcement image')
  const publishAt = input.publishAt === undefined || input.publishAt === null || input.publishAt === ''
    ? null
    : input.publishAt
  const timezoneOffsetMinutes = input.timezoneOffsetMinutes === undefined
    ? new Date(now).getTimezoneOffset()
    : input.timezoneOffsetMinutes
  const publishAtTimezoneOffsetMinutes = input.publishAtTimezoneOffsetMinutes === undefined
    ? timezoneOffsetMinutes
    : input.publishAtTimezoneOffsetMinutes

  if (!title || title.length > 150) {
    return { error: 'Announcement title is required and must be 150 characters or fewer.' }
  }
  if (!message || message.length > 10000) {
    return { error: 'Announcement message is required and must be 10,000 characters or fewer.' }
  }
  if (!announcementTypes.has(type)) {
    return { error: 'Choose a valid announcement type.' }
  }
  if (!['draft', 'published'].includes(requestedStatus)) {
    return { error: 'Choose draft or publish as the announcement status.' }
  }
  if (normalizedImage.error) return normalizedImage
  if (publishAt !== null && (
    !Number.isSafeInteger(publishAt)
    || publishAt < 0
    || !Number.isFinite(new Date(publishAt).getTime())
  )) {
    return { error: 'Provide a valid announcement publication date.' }
  }
  if (publishAt !== null) {
    if (![timezoneOffsetMinutes, publishAtTimezoneOffsetMinutes].every((offset) => Number.isSafeInteger(offset) && Math.abs(offset) <= 840)) {
      return { error: 'Provide a valid timezone for the announcement publication date.' }
    }
    if (localDate(publishAt, publishAtTimezoneOffsetMinutes) < localDate(now, timezoneOffsetMinutes)) {
      return { error: 'The publication date cannot be before the current local day.' }
    }
  }

  const status = requestedStatus === 'draft'
    ? 'draft'
    : publishAt !== null && publishAt > now
      ? 'scheduled'
      : 'published'

  return {
    announcement: {
      title,
      message,
      type,
      status,
      publishAt,
      image: normalizedImage.image || null,
    },
  }
}
