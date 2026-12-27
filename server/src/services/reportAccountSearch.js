import User from '../models/User.js'
import { rolesOf } from '../utils/safeUser.js'
import { ensure } from './domain.js'
import { normalizeText } from './tutors.js'

export async function searchReportAccounts(query = {}) {
  ensure(typeof query.q === 'string' && query.q.trim().length >= 2 && query.q.length <= 80,
    400, 'Nhập tên từ 2 đến 80 ký tự.')
  ensure(['parent', 'tutor'].includes(query.role), 400, 'Chọn vai trò phụ huynh hoặc gia sư.')
  const accents = { a: 'aàáạảãâầấậẩẫăằắặẳẵ', e: 'eèéẹẻẽêềếệểễ', i: 'iìíịỉĩ',
    o: 'oòóọỏõôồốộổỗơờớợởỡ', u: 'uùúụủũưừứựửữ', y: 'yỳýỵỷỹ', d: 'dđ' }
  const pattern = [...normalizeText(query.q.trim())].map(c => accents[c]
    ? `[${accents[c]}]` : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')
  const rows = await User.find({ role: { $ne: 'admin' }, accountStatus: 'active',
    deletedRoles: { $ne: query.role },
    $and: [{ $or: [{ role: query.role }, { otherProfile: { $exists: true } }] },
      { $or: [{ name: { $regex: pattern, $options: 'i' } },
        { 'profile.displayName': { $regex: pattern, $options: 'i' } },
        { 'otherProfile.displayName': { $regex: pattern, $options: 'i' } }] }],
  }).select('name role profile.displayName otherProfile.displayName deletedRoles').sort({ name: 1, _id: 1 }).limit(20).lean()
  return { items: rows.filter(row => rolesOf(row).includes(query.role)).map(row => ({
    id: String(row._id), name: row.name, role: query.role,
    displayName: (row.role === query.role ? row.profile : row.otherProfile)?.displayName || row.name,
  })) }
}
