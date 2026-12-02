export const reportCategories = [
  'general_feedback',
  'bug_report',
  'technical_issue',
  'exercise_info',
  'account_login',
  'workout_tracking',
  'feature_request',
  'other',
]

export const reportStatuses = ['pending', 'in_progress', 'resolved', 'closed']

function cleanText(value) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
}

export function normalizeReportSubmission(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Provide valid report details.' }
  }

  const category = input.category
  const subject = typeof input.subject === 'string'
    ? cleanText(input.subject).replace(/\s+/g, ' ')
    : ''
  const description = typeof input.description === 'string'
    ? cleanText(input.description.replace(/\r\n?/g, '\n'))
    : ''

  if (!reportCategories.includes(category)) {
    return { error: 'Choose a valid report category.' }
  }
  if (!subject || subject.length > 150) {
    return { error: 'A report subject is required and must be 150 characters or fewer.' }
  }
  if (!description || description.length > 10000) {
    return { error: 'A report description is required and must be 10,000 characters or fewer.' }
  }

  return { report: { category, subject, description } }
}

export function normalizeReportAdminUpdate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Provide valid report updates.' }
  }

  const hasStatus = Object.prototype.hasOwnProperty.call(input, 'status')
  const hasAdminNote = Object.prototype.hasOwnProperty.call(input, 'adminNote')
  const hasResolutionDetails = Object.prototype.hasOwnProperty.call(input, 'resolutionDetails')
  if (!hasStatus && !hasAdminNote && !hasResolutionDetails) {
    return { error: 'Provide a status, internal note, or resolution response to save.' }
  }
  if (hasStatus && !reportStatuses.includes(input.status)) {
    return { error: 'Choose a valid report status.' }
  }

  let adminNote
  if (hasAdminNote) {
    if (typeof input.adminNote !== 'string') {
      return { error: 'Internal notes must be text.' }
    }
    adminNote = cleanText(input.adminNote)
    if (!adminNote || adminNote.length > 3000) {
      return { error: 'An internal note is required and must be 3,000 characters or fewer.' }
    }
  }

  let resolutionDetails
  if (hasResolutionDetails) {
    if (typeof input.resolutionDetails !== 'string') {
      return { error: 'Resolution information must be text.' }
    }
    resolutionDetails = cleanText(input.resolutionDetails)
    if (resolutionDetails.length > 5000) {
      return { error: 'Resolution information must be 5,000 characters or fewer.' }
    }
  }

  return {
    update: {
      ...(hasStatus ? { status: input.status } : {}),
      ...(hasAdminNote ? { adminNote } : {}),
      ...(hasResolutionDetails ? { resolutionDetails } : {}),
    },
  }
}
