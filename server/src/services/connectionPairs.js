export const activeConnectionFilter = { status: { $in: ['pending', 'chat', 'confirmed'] }, endedAt: null }

export function listDuplicateConnectionPairs(db) {
  return db.collection('connections').aggregate([
    { $match: activeConnectionFilter },
    { $group: { _id: { parentId: '$parentId', tutorId: '$tutorId' }, count: { $sum: 1 }, connectionIds: { $push: '$_id' } } },
    { $match: { count: { $gt: 1 } } },
    { $sort: { '_id.parentId': 1, '_id.tutorId': 1 } },
  ]).toArray()
}

export async function ensureConnectionPairIndex(db) {
  const duplicates = await listDuplicateConnectionPairs(db)
  if (duplicates.length) return { indexed: false, duplicates }
  await db.collection('connections').createIndex({ parentId: 1, tutorId: 1 }, {
    name: 'unique_live_connection_pair', unique: true, partialFilterExpression: activeConnectionFilter,
  })
  return { indexed: true, duplicates: [] }
}
