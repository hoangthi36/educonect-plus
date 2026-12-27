import { collection, notify, transaction } from './domain.js'
import { processPendingRankingJobs } from './ranking.js'
import { computeCurrentPeriod } from './reviews.js'

export async function processReviewReminders({ asOf = new Date(), limit = 100 } = {}) {
  const classes = collection('teachingRecords')
  const due = {
    status: 'active',
    parentId: { $type: 'string', $ne: '' },
    $or: [
      { nextReminderAt: { $lte: asOf } },
      // Older classes have no schedule. Initialize it from the same anchor as the form.
      { nextReminderAt: null, $or: [
        { confirmedAt: { $type: ['date', 'string'] } },
        { createdAt: { $type: ['date', 'string'] } },
      ] },
    ],
  }
  const batch = await classes.find(due, { projection: { _id: 1 } })
    .sort({ nextReminderAt: 1, _id: 1 }).limit(limit).toArray()
  let sent = 0
  let failed = 0
  for (const { _id } of batch) {
    try {
      const delivered = await transaction(async session => {
        const record = await classes.findOne({ ...due, _id }, { session })
        if (!record) return false
        const { cycleNumber, periodKey, periodEnd } = computeCurrentPeriod(record, asOf)
        // Write the class in the same transaction as the notification. A concurrent
        // close, submission or second worker forces a retry against current state.
        await classes.updateOne({ _id }, { $set: { nextReminderAt: periodEnd } }, { session })
        if (cycleNumber === 1) return false
        const reviewId = `${_id}:${record.parentId}:${periodKey}`
        const key = `periodic:${reviewId}`
        if (await collection('reviews').findOne({ _id: reviewId }, { session })) return false
        if (await collection('notifications').findOne({ _id: key }, { session })) return false
        await notify(key, record.parentId, 'periodicReviewRequested', _id, session, 'parent')
        return true
      })
      if (delivered) sent += 1
    } catch {
      failed += 1
    }
  }
  return { sent, failed }
}

export function startReviewWorker({ intervalMs = 30_000 } = {}) {
  let stopped = false
  let timer
  let running
  async function tick() {
    const results = await Promise.allSettled([processPendingRankingJobs(), processReviewReminders()])
    for (const [i, result] of results.entries()) {
      const failed = result.status === 'rejected' ? 'batch' : result.value.failed
      if (failed) console.error('UC10 worker failed', i === 0 ? 'ranking' : 'reminders', failed)
    }
    if (!stopped) timer = setTimeout(() => { running = tick() }, intervalMs).unref()
  }
  running = tick()
  return () => {
    stopped = true
    clearTimeout(timer)
    return running
  }
}
