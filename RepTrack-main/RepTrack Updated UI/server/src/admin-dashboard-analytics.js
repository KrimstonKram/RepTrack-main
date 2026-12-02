const dayMs = 24 * 60 * 60 * 1000

const rangeOptions = {
  '7d': { label: 'Last 7 days', granularity: 'day', days: 7 },
  '30d': { label: 'Last 30 days', granularity: 'day', days: 30 },
  '90d': { label: 'Last 90 days', granularity: 'week', days: 90 },
  year: { label: 'This year', granularity: 'month' },
  all: { label: 'All time', granularity: 'month' },
}

export function resolveAdminDashboardRange(value, now = Date.now()) {
  if (!Object.hasOwn(rangeOptions, value)) return null
  const option = rangeOptions[value]

  const current = new Date(now)
  const today = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate())
  let startAt = null
  if (option.days) startAt = today - (option.days - 1) * dayMs
  if (value === 'year') startAt = Date.UTC(current.getUTCFullYear(), 0, 1)

  return {
    value,
    label: option.label,
    granularity: option.granularity,
    startAt,
    endAt: now,
  }
}

function getBucketStart(timestamp, granularity) {
  const date = new Date(timestamp)
  if (granularity === 'month') {
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
  }
  if (granularity === 'week') {
    const weekdayFromMonday = (date.getUTCDay() + 6) % 7
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - weekdayFromMonday)
  }
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function formatBucket(timestamp, granularity) {
  const date = new Date(timestamp)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  if (granularity === 'month') return `${year}-${month}-01`
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function fillAdminDashboardTrend(rows, range, firstActivityAt = null) {
  const firstBucketAt = range.value === 'all'
    ? getBucketStart(firstActivityAt ?? range.endAt, range.granularity)
    : getBucketStart(range.startAt, range.granularity)
  const endBucketAt = getBucketStart(range.endAt, range.granularity)
  const counts = new Map(rows.map((row) => [String(row.bucket), Number(row.count)]))
  const results = []

  for (let cursor = firstBucketAt; cursor <= endBucketAt;) {
    const bucket = formatBucket(cursor, range.granularity)
    results.push({ bucket, count: counts.get(bucket) ?? 0 })
    const date = new Date(cursor)
    if (range.granularity === 'month') {
      cursor = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
    } else {
      cursor += range.granularity === 'week' ? 7 * dayMs : dayMs
    }
  }

  return results
}
