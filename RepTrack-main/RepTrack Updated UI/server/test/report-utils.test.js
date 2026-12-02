import assert from 'node:assert/strict'
import test from 'node:test'
import {
  normalizeReportAdminUpdate,
  normalizeReportSubmission,
} from '../src/report-utils.js'

test('report submissions normalize valid input and reject invalid content', () => {
  assert.deepEqual(normalizeReportSubmission({
    category: 'bug_report',
    subject: '  Workout logger issue  ',
    description: '  Saving failed.\r\nPlease investigate.  ',
    userId: 999,
  }), {
    report: {
      category: 'bug_report',
      subject: 'Workout logger issue',
      description: 'Saving failed.\nPlease investigate.',
    },
  })

  assert.match(normalizeReportSubmission(null).error, /details/)
  assert.match(normalizeReportSubmission({
    category: 'unknown',
    subject: 'Issue',
    description: 'Details',
  }).error, /category/)
  assert.match(normalizeReportSubmission({
    category: 'bug_report',
    subject: '  ',
    description: 'Details',
  }).error, /subject/)
  assert.match(normalizeReportSubmission({
    category: 'bug_report',
    subject: 'Issue',
    description: 'x'.repeat(10001),
  }).error, /description/)
})

test('report admin updates validate statuses and private notes', () => {
  assert.deepEqual(normalizeReportAdminUpdate({
    status: 'resolved',
    adminNote: ' Reviewed logs. ',
    resolutionDetails: ' The issue is fixed. ',
  }), {
    update: {
      status: 'resolved',
      adminNote: 'Reviewed logs.',
      resolutionDetails: 'The issue is fixed.',
    },
  })
  assert.match(normalizeReportAdminUpdate({ status: 'unknown' }).error, /status/)
  assert.match(normalizeReportAdminUpdate({ adminNote: ' ' }).error, /internal note/)
  assert.match(normalizeReportAdminUpdate({}).error, /Provide a status/)
  assert.match(normalizeReportAdminUpdate({
    resolutionDetails: 'x'.repeat(5001),
  }).error, /Resolution information/)
})
