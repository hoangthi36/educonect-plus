import { Types, isObjectIdOrHexString } from 'mongoose'
import { hasContact } from './connections.js'

const legacyStatus = value => value === 'open' ? 'published'
  : ['draft', 'pending', 'published', 'needs_edit', 'hidden', 'closed'].includes(value) ? value : 'pending'

// Upgrade in place before serving requests. IDs, versions, dates and connection
// references remain valid; original fields and lifecycle are retained for recovery.
export async function migrateLegacyPosts(db) {
  const posts = db.collection('posts')
  const filter = { authorId: { $exists: false }, owner: { $type: 'string' }, role: { $in: ['parent', 'tutor'] } }
  let migrated = 0
  for await (const post of posts.find(filter)) {
    const user = isObjectIdOrHexString(post.owner)
      ? await db.collection('users').findOne({ _id: new Types.ObjectId(post.owner) }, { projection: { name: 1, profile: 1, otherProfile: 1, role: 1 } })
      : null
    const profile = user?.role === post.role ? user?.profile : user?.otherProfile
    const fallback = post.role === 'tutor' ? 'Gia sư' : 'Phụ huynh'
    const name = profile?.displayName || user?.name || fallback
    const deleted = post.status === 'deleted'
    const status = legacyStatus(deleted ? post.deletedFrom : post.status)
    const result = await posts.updateOne({ ...filter, _id: post._id, version: post.version }, { $set: {
      authorId: post.owner,
      authorRole: post.role,
      authorName: hasContact(name) ? fallback : name,
      kind: post.role === 'tutor' ? 'tutor_promo' : 'parent_need',
      content: post.description || '',
      location: post.area || '',
      fee: Number.isSafeInteger(post.budget) && post.budget > 0 ? post.budget : null,
      status,
      images: [],
      pendingImageCount: 0,
      deletedAt: deleted ? (post.deletedAt || post.updatedAt || post.createdAt || new Date()) : null,
      deletedBy: post.deletedBy || null,
      statusBeforeDelete: deleted ? status : null,
      moderationReason: post.moderationReason || '',
      createdByAdminId: post.actorId && post.actorId !== post.owner ? post.actorId : null,
      updatedByAdminId: null,
      legacyTextPost: { status: post.status, deletedFrom: post.deletedFrom ?? null, hiddenFrom: post.hiddenFrom ?? null },
    } })
    migrated += result.modifiedCount
  }
  return migrated
}
