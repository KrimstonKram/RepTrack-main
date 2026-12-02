import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fillAdminDashboardTrend,
  resolveAdminDashboardRange,
} from '../src/admin-dashboard-analytics.js'

test('dashboard range filters use UTC calendar boundaries and reject unsupported values', () => {
  const now = Date.UTC(2026, 5, 17, 15, 30)

  assert.deepEqual(resolveAdminDashboardRange('7d', now), {
    value: '7d',
    label: 'Last 7 days',
    granularity: 'day',
    startAt: Date.UTC(2026, 5, 11),
    endAt: now,
  })
  assert.equal(resolveAdminDashboardRange('90d', now).granularity, 'week')
  assert.equal(resolveAdminDashboardRange('year', now).startAt, Date.UTC(2026, 0, 1))
  assert.equal(resolveAdminDashboardRange('unsupported', now), null)
  assert.equal(resolveAdminDashboardRange('__proto__', now), null)
})

test('dashboard trends include zero-count buckets and align weekly buckets to Monday', () => {
  const range = resolveAdminDashboardRange('90d', Date.UTC(2026, 5, 17, 15, 30))
  const trend = fillAdminDashboardTrend([
    { bucket: '2026-03-23', count: 2 },
    { bucket: '2026-04-06', count: 1 },
  ], range)

  assert.equal(trend[0].bucket, '2026-03-16')
  assert.equal(trend[0].count, 0)
  assert.equal(trend[1].bucket, '2026-03-23')
  assert.equal(trend[1].count, 2)
  assert.equal(trend[2].bucket, '2026-03-30')
  assert.equal(trend[2].count, 0)
  assert.equal(trend[3].bucket, '2026-04-06')
  assert.equal(trend[3].count, 1)
  assert.equal(trend.at(-1).bucket, '2026-06-15')
})

test('all-time monthly trends begin with the earliest event and pad missing months', () => {
  const range = resolveAdminDashboardRange('all', Date.UTC(2026, 5, 17, 15, 30))
  const trend = fillAdminDashboardTrend([
    { bucket: '2026-01-01', count: 3 },
    { bucket: '2026-03-01', count: 1 },
  ], range, Date.UTC(2026, 0, 9))

  assert.deepEqual(trend, [
    { bucket: '2026-01-01', count: 3 },
    { bucket: '2026-02-01', count: 0 },
    { bucket: '2026-03-01', count: 1 },
    { bucket: '2026-04-01', count: 0 },
    { bucket: '2026-05-01', count: 0 },
    { bucket: '2026-06-01', count: 0 },
  ])
})

test('empty all-time trends start at the current month', () => {
  const now = Date.UTC(2026, 5, 17, 15, 30)
  const range = resolveAdminDashboardRange('all', now)

  assert.deepEqual(fillAdminDashboardTrend([], range), [
    { bucket: '2026-06-01', count: 0 },
  ])
})
