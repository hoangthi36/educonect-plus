import { profileOf } from '../utils/safeUser.js'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { hasContact } from './connections.js'
import { collection, ensure } from './domain.js'

const EARTH_RADIUS_KM = 6371
const DEFAULT_PRIORITY_SCORE = 68
const DEFAULT_RADIUS_KM = 10
const VALID_SORTS = new Set(['relevance', 'price_asc', 'price_desc', 'distance'])

export function normalizeText(value) {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const a = sinLat * sinLat + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function isValidLatLng(lat, lng) {
  return (
    Number.isFinite(lat)
    && Number.isFinite(lng)
    && lat >= -90
    && lat <= 90
    && lng >= -180
    && lng <= 180
  )
}

export function extractCoords(profile) {
  const coords = profile?.coordinates
  if (!coords || typeof coords !== 'object') return null

  if (coords.type === 'Point' && Array.isArray(coords.coordinates) && coords.coordinates.length === 2) {
    const [lng, lat] = coords.coordinates
    return isValidLatLng(lat, lng) ? { lat, lng } : null
  }

  if ('lat' in coords && 'lng' in coords) {
    return isValidLatLng(coords.lat, coords.lng) ? { lat: coords.lat, lng: coords.lng } : null
  }

  return null
}

export function encodeCursor(payload) {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
}

export function decodeCursor(token) {
  if (typeof token !== 'string' || !token.trim() || token.length > 512) {
    throw validationError({ cursor: 'Con trỏ phân trang không hợp lệ.' })
  }
  try {
    const parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid shape')
    }
    if (!Number.isSafeInteger(parsed.offset) || parsed.offset < 0) {
      throw new Error('Invalid offset')
    }
    if (parsed.asOf !== undefined) {
      if (typeof parsed.asOf !== 'string' || Number.isNaN(Date.parse(parsed.asOf))) {
        throw new Error('Invalid asOf')
      }
    }
    return { offset: parsed.offset, asOf: parsed.asOf }
  } catch {
    throw validationError({ cursor: 'Con trỏ phân trang không hợp lệ.' })
  }
}

function readOptionalText(query, key, maxLength, fields) {
  const raw = query[key]
  if (raw === undefined || raw === '') return ''
  if (typeof raw !== 'string') {
    fields[key] = 'Giá trị bộ lọc phải là chuỗi.'
    return ''
  }
  const value = raw.trim()
  if (value.length > maxLength) {
    fields[key] = `Tối đa ${maxLength} ký tự.`
    return ''
  }
  return value
}

function readPositiveInteger(query, key, fields, { max = Number.MAX_SAFE_INTEGER, label = 'Giá trị' } = {}) {
  const raw = query[key]
  if (raw === undefined || raw === '') return null
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    fields[key] = `${label} phải là số nguyên dương.`
    return null
  }
  const text = String(raw).trim()
  if (!text) return null
  if (!/^\d+$/.test(text)) {
    fields[key] = `${label} phải là số nguyên dương.`
    return null
  }
  const parsed = Number(text)
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > max) {
    fields[key] = max < Number.MAX_SAFE_INTEGER
      ? `${label} phải từ 1 đến ${max}.`
      : `${label} phải là số nguyên dương.`
    return null
  }
  return parsed
}

function readFiniteNumber(query, key, fields, label) {
  const raw = query[key]
  if (raw === undefined || raw === '') return null
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    fields[key] = `${label} không hợp lệ.`
    return null
  }
  const text = String(raw).trim()
  if (!text) return null
  const parsed = Number(text)
  if (!Number.isFinite(parsed)) {
    fields[key] = `${label} không hợp lệ.`
    return null
  }
  return parsed
}

export function parseSearchQuery(query = {}) {
  const fields = {}
  const q = readOptionalText({ ...query, q: query.q || query.name }, 'q', 120, fields)
  const subject = readOptionalText(query, 'subject', 100, fields)
  const level = readOptionalText(query, 'level', 100, fields)
  const location = readOptionalText(query, 'location', 100, fields)

  const minPrice = readPositiveInteger(query, 'minPrice', fields, { label: 'Học phí tối thiểu' })
  const maxPrice = readPositiveInteger(query, 'maxPrice', fields, { label: 'Học phí tối đa' })
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    fields.maxPrice = 'Học phí tối đa phải lớn hơn hoặc bằng tối thiểu.'
  }

  let near = false
  if (query.near !== undefined && query.near !== '') {
    if (query.near === 'true' || query.near === '1' || query.near === true) near = true
    else if (query.near === 'false' || query.near === '0' || query.near === false) near = false
    else fields.near = 'Giá trị ưu tiên gần không hợp lệ.'
  }

  const lat = readFiniteNumber(query, 'lat', fields, 'Vĩ độ')
  const lng = readFiniteNumber(query, 'lng', fields, 'Kinh độ')
  const hasLat = query.lat !== undefined && String(query.lat).trim() !== ''
  const hasLng = query.lng !== undefined && String(query.lng).trim() !== ''
  if (hasLat !== hasLng) {
    fields[hasLat ? 'lng' : 'lat'] = 'Cần truyền đủ cả lat và lng.'
  } else if (lat != null && lng != null && !isValidLatLng(lat, lng)) {
    if (lat < -90 || lat > 90) fields.lat = 'Vĩ độ phải nằm trong [-90, 90].'
    if (lng < -180 || lng > 180) fields.lng = 'Kinh độ phải nằm trong [-180, 180].'
  }

  const radius = readFiniteNumber(query, 'radius', fields, 'Bán kính')
  if (radius != null) {
    if (radius <= 0 || radius > 200) fields.radius = 'Bán kính phải lớn hơn 0 và tối đa 200 km.'
    else if (lat == null || lng == null) fields.radius = 'Cần tọa độ lat/lng khi lọc theo bán kính.'
  }

  const rawSort = query.sort === undefined || query.sort === '' ? 'relevance' : query.sort === 'fee' ? 'price_asc' : query.sort
  let sort = 'relevance'
  if (typeof rawSort !== 'string' || !VALID_SORTS.has(rawSort)) {
    fields.sort = 'Cách sắp xếp không hợp lệ.'
  } else {
    sort = rawSort
    if (sort === 'distance' && (lat == null || lng == null)) {
      fields.sort = 'Cần tọa độ lat/lng để sắp xếp theo khoảng cách.'
    }
  }

  const limit = readPositiveInteger(query, 'limit', fields, { max: 50, label: 'Số lượng mỗi trang' }) ?? 12

  let cursor = null
  if (query.cursor !== undefined && query.cursor !== '') {
    try {
      cursor = decodeCursor(query.cursor)
    } catch (error) {
      fields.cursor = error.fields?.cursor || 'Con trỏ phân trang không hợp lệ.'
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  return {
    q,
    subject,
    level,
    location,
    minPrice,
    maxPrice,
    near,
    lat,
    lng,
    radius,
    sort,
    limit,
    cursor,
  }
}

export function matchOffers(profile, filters = {}) {
  const subjectNorm = normalizeText(filters.subject)
  const levelNorm = normalizeText(filters.level)
  const minPrice = filters.minPrice ?? null
  const maxPrice = filters.maxPrice ?? null

  if (Array.isArray(profile?.offers) && profile.offers.length > 0) {
    const matched = profile.offers.filter((offer) => {
      if (!offer || typeof offer !== 'object') return false
      if (subjectNorm) {
        const target = levelNorm
          ? normalizeText(offer.subject)
          : normalizeText(`${offer.subject || ''} ${offer.level || ''}`)
        if (!target.includes(subjectNorm)) return false
      }
      if (levelNorm && !normalizeText(offer.level).includes(levelNorm)) return false
      if (minPrice != null && (!Number.isFinite(offer.fee) || offer.fee < minPrice)) return false
      if (maxPrice != null && (!Number.isFinite(offer.fee) || offer.fee > maxPrice)) return false
      return true
    })

    if (!matched.length) return null

    let primary = matched[0]
    for (const offer of matched) {
      if (Number.isFinite(offer.fee) && (!Number.isFinite(primary.fee) || offer.fee < primary.fee)) {
        primary = offer
      }
    }

    return {
      matched,
      primary,
      rate: Number.isFinite(primary.fee) ? primary.fee : null,
      durationMinutes: Number.isFinite(primary.minutes) ? primary.minutes : null,
      legacy: false,
    }
  }

  // Do not infer class/level for legacy profiles lacking structured offers.
  if (levelNorm) return null

  if (subjectNorm) {
    const subjects = Array.isArray(profile?.subjects) ? profile.subjects : []
    if (!subjects.some((item) => normalizeText(item).includes(subjectNorm))) return null
  }

  const fee = Number.isFinite(profile?.sessionFee) ? profile.sessionFee : null
  if (minPrice != null && (fee == null || fee < minPrice)) return null
  if (maxPrice != null && (fee == null || fee > maxPrice)) return null

  return {
    matched: [],
    primary: null,
    rate: fee,
    durationMinutes: Number.isFinite(profile?.sessionDurationMinutes) ? profile.sessionDurationMinutes : null,
    legacy: true,
  }
}

function extractStatsMetrics(stats) {
  const P = Number.isFinite(stats?.priorityScore)
    ? stats.priorityScore
    : (Number.isFinite(stats?.P) ? stats.P : DEFAULT_PRIORITY_SCORE)
  const ratingCount = Number.isInteger(stats?.N) && stats.N >= 0
    ? stats.N
    : (Number.isInteger(stats?.ratingCount) && stats.ratingCount >= 0 ? stats.ratingCount : 0)
  const D = Number.isFinite(stats?.D) && stats.D >= 0
    ? stats.D
    : (Number.isFinite(stats?.penaltyPoints) && stats.penaltyPoints >= 0 ? stats.penaltyPoints : 0)
  const ratingAvg = ratingCount > 0 && Number.isFinite(stats?.ratingAvg) ? stats.ratingAvg : null
  const positiveRate = ratingCount > 0 && Number.isFinite(stats?.positiveRate) ? stats.positiveRate : null
  return { P, N: ratingCount, D, ratingCount, ratingAvg, positiveRate }
}

export function computeSearchRank({ id, stats, coords, rate, filters = {} }) {
  const { P } = extractStatsMetrics(stats)
  const hasUserCoords = filters.lat != null && filters.lng != null
  const useNear = Boolean(filters.near && hasUserCoords)
  const rawDistance = hasUserCoords && coords
    ? haversineKm(filters.lat, filters.lng, coords.lat, coords.lng)
    : null

  if (filters.radius != null && hasUserCoords) {
    if (rawDistance == null || rawDistance > filters.radius) return null
  }

  let X
  let unknownDistance = false
  if (useNear) {
    if (rawDistance != null) {
      const radiusRef = filters.radius ?? DEFAULT_RADIUS_KM
      const A = 100 * Math.max(0, 1 - rawDistance / radiusRef)
      X = 0.70 * A + 0.30 * P
    } else {
      X = -1
      unknownDistance = true
    }
  } else {
    X = 0.70 * 100 + 0.30 * P
    unknownDistance = filters.sort === 'distance' && rawDistance == null
  }

  return {
    P,
    X,
    distanceKm: rawDistance == null ? null : Math.round(rawDistance * 100) / 100,
    unknownDistance,
    rate,
    id,
  }
}

function compareIds(left, right) {
  if (left === right) return 0
  return left < right ? -1 : 1
}

function getVietnamDayIndex(now) {
  const dateText = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now)
  const [year, month, day] = dateText.split('-').map(Number)
  return Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(2026, 0, 1)) / 86_400_000)
}

export function selectFeatured(candidates, now = new Date()) {
  const primary = candidates
    .filter((item) => item.P >= 70)
    .sort((a, b) => (b.P - a.P) || (b.N - a.N) || compareIds(a.id, b.id))

  const selected = primary.slice(0, 9)
  const chosen = new Set(selected.map((item) => item.id))

  const discovery = candidates
    .filter((item) => !chosen.has(item.id) && item.N < 3 && item.P >= 60 && item.D === 0)
    .sort((a, b) => compareIds(a.id, b.id))

  if (discovery.length > 0) {
    const dayIndex = getVietnamDayIndex(now)
    const index = ((dayIndex % discovery.length) + discovery.length) % discovery.length
    selected.push(discovery[index])
  } else if (primary.length > 9) {
    selected.push(primary[9])
  }

  return selected
}

function cleanText(value, fallback = '') {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (!trimmed) return fallback
  return hasContact(trimmed) ? fallback : trimmed
}

function sanitizeOffer(offer) {
  return {
    subject: cleanText(offer?.subject),
    level: cleanText(offer?.level),
    fee: Number.isFinite(offer?.fee) ? offer.fee : null,
    minutes: Number.isFinite(offer?.minutes) ? offer.minutes : null,
    availability: cleanText(offer?.availability),
  }
}

function uniqueNonEmpty(values) {
  const seen = new Set()
  const out = []
  for (const item of values) {
    if (!item || seen.has(item)) continue
    seen.add(item)
    out.push(item)
  }
  return out
}

function extractVerifiedDocuments(record) {
  return (record?.documents || [])
    .filter((doc) => doc?.status === 'verified' && !['identity', 'identityBack'].includes(doc.kind))
    .map((doc) => doc.kind)
}

export function toPublicTutorCard(record, stats, match, rank) {
  const profile = record?.profile ?? {}
  const name = cleanText(profile.displayName || record?.name, 'Gia sư')
  const location = cleanText(profile.location)
  const ward = cleanText(profile.ward)
  const relativeLocation = ward && location ? `${ward}, ${location}` : (location || ward)

  const offers = Array.isArray(profile.offers)
    ? profile.offers.map(sanitizeOffer).filter((item) => item.subject || item.level)
    : []
  const subjects = offers.length > 0
    ? uniqueNonEmpty(offers.map((item) => item.subject))
    : uniqueNonEmpty((profile.subjects || []).map((item) => cleanText(item)))
  const { ratingCount, ratingAvg } = extractStatsMetrics(stats)

  return {
    id: String(record._id),
    name,
    avatar: record.avatar ?? null,
    headline: cleanText(profile.headline),
    location: relativeLocation,
    ward,
    subjects,
    experience: cleanText(profile.experience),
    rate: match?.rate ?? null,
    durationMinutes: match?.durationMinutes ?? null,
    matchedOffer: match?.primary ? sanitizeOffer(match.primary) : null,
    offers,
    verified: true,
    verifiedDocuments: extractVerifiedDocuments(record),
    ratingAvg,
    ratingCount,
    distanceKm: rank?.distanceKm ?? null,
  }
}

export function toPublicTutorDetail(record, stats) {
  const profile = record?.profile ?? {}
  const match = matchOffers(profile, {})
  const card = toPublicTutorCard(record, stats, match, null)
  const degree = cleanText(profile.degree)
  const major = cleanText(profile.major)
  const institution = cleanText(profile.institution)
  const education = [degree, major, institution].filter(Boolean).join(' · ')
  const { positiveRate } = extractStatsMetrics(stats)
  const availability = uniqueNonEmpty(card.offers.map((item) => item.availability))

  return {
    ...card,
    education,
    occupation: cleanText(profile.occupation),
    institution,
    degree,
    major,
    introduction: cleanText(profile.headline),
    approach: cleanText(profile.method),
    achievements: cleanText(profile.achievements),
    availability,
    positiveRate,
    criteriaSummary: Array.isArray(stats?.criteriaSummary) ? stats.criteriaSummary : [],
  }
}

async function loadEligibleTutors() {
  const records = await collection('verification').find({ status: 'verified' }).toArray()
  if (!records.length) return []

  const validIds = records.map((item) => String(item._id)).filter(isObjectIdOrHexString)
  if (!validIds.length) return []

  const activeUsers = await User.find({
    _id: { $in: validIds },
    accountStatus: 'active',
    deletedRoles: { $ne: 'tutor' },
    'tutorIncidents.3': { $exists: false },
  }).select('name role profile otherProfile deletedRoles')
  const activeSet = new Map(activeUsers.map(user => [user.id, user]))

  const eligibleRecords = records.map(record => liveRecord(record, activeSet.get(String(record._id)))).filter(Boolean)
  if (!eligibleRecords.length) return []

  const eligibleIds = eligibleRecords.map((record) => String(record._id))
  const [statsDocs, discovery] = await Promise.all([
    collection('tutorStats').find({ _id: { $in: eligibleIds } }).toArray(),
    collection('tutorDiscovery').find({ _id: { $in: eligibleIds } }, { projection: { photo: 0 } }).toArray(),
  ])
  const settings = new Map(discovery.map(row => [row._id, row]))
  const statsMap = new Map(statsDocs.map((doc) => [String(doc._id), doc]))

  return eligibleRecords.map((record) => ({
    record: withDiscovery(record, settings.get(String(record._id))),
    stats: statsMap.get(String(record._id)) ?? null,
  }))
}

function matchesLocation(profile, locationNorm) {
  if (!locationNorm) return true
  const locationText = normalizeText(`${profile?.location || ''} ${profile?.ward || ''}`)
  return locationText.includes(locationNorm)
}

function matchesFreeText(record, matchedOffers, qNorm) {
  if (!qNorm) return true
  const profile = record?.profile ?? {}
  const baseParts = [
    profile.displayName || record?.name || '',
    profile.headline || '',
    profile.location || '',
    profile.ward || '',
    profile.degree || '',
    profile.major || '',
    profile.institution || '',
  ]
  const offerParts = Array.isArray(profile.offers) && profile.offers.length > 0
    ? matchedOffers.map((item) => `${item.subject || ''} ${item.level || ''}`)
    : (profile.subjects || [])
  const combined = normalizeText([...baseParts, ...offerParts].join(' '))
  return combined.includes(qNorm)
}

export async function listFeaturedTutors(query = {}) {
  const filters = parseSearchQuery({
    subject: query.subject,
    level: query.level,
    location: query.location,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
  })
  const locationNorm = normalizeText(filters.location)
  const eligible = await loadEligibleTutors()

  const candidates = []
  for (const { record, stats } of eligible) {
    const profile = record.profile ?? {}
    if (!matchesLocation(profile, locationNorm)) continue
    const match = matchOffers(profile, filters)
    if (!match) continue

    const { P, N, D } = extractStatsMetrics(stats)
    candidates.push({
      id: String(record._id),
      P,
      N,
      D,
      card: toPublicTutorCard(record, stats, match, null),
    })
  }

  const chosen = selectFeatured(candidates)
  return {
    items: chosen.map((item) => item.card),
    asOf: new Date().toISOString(),
  }
}

function compareSearchCandidates(a, b, sort) {
  if (sort === 'price_asc') {
    const missingA = a.rank.rate == null ? 1 : 0
    const missingB = b.rank.rate == null ? 1 : 0
    if (missingA !== missingB) return missingA - missingB
    if (a.rank.rate !== b.rank.rate) return a.rank.rate - b.rank.rate
    return (b.rank.P - a.rank.P) || compareIds(a.id, b.id)
  }

  if (sort === 'price_desc') {
    const missingA = a.rank.rate == null ? 1 : 0
    const missingB = b.rank.rate == null ? 1 : 0
    if (missingA !== missingB) return missingA - missingB
    if (a.rank.rate !== b.rank.rate) return b.rank.rate - a.rank.rate
    return (b.rank.P - a.rank.P) || compareIds(a.id, b.id)
  }

  if (sort === 'distance') {
    if (a.rank.unknownDistance !== b.rank.unknownDistance) {
      return a.rank.unknownDistance ? 1 : -1
    }
    if (a.rank.distanceKm !== b.rank.distanceKm) {
      return (a.rank.distanceKm ?? Infinity) - (b.rank.distanceKm ?? Infinity)
    }
    return (b.rank.P - a.rank.P) || compareIds(a.id, b.id)
  }

  if (a.rank.unknownDistance !== b.rank.unknownDistance) {
    return a.rank.unknownDistance ? 1 : -1
  }
  return (b.rank.X - a.rank.X) || (b.rank.P - a.rank.P) || compareIds(a.id, b.id)
}

export async function searchTutors(query = {}) {
  const filters = parseSearchQuery(query)
  const asOf = filters.cursor?.asOf ?? new Date().toISOString()
  const offset = filters.cursor?.offset ?? 0
  const locationNorm = normalizeText(filters.location)
  const qNorm = normalizeText(filters.q)
  const eligible = await loadEligibleTutors()

  const ranked = []
  for (const { record, stats } of eligible) {
    const profile = record.profile ?? {}
    if (!matchesLocation(profile, locationNorm)) continue

    const match = matchOffers(profile, filters)
    if (!match) continue
    if (!matchesFreeText(record, match.matched, qNorm)) continue

    const rank = computeSearchRank({
      id: String(record._id),
      stats,
      coords: extractCoords(profile),
      rate: match.rate,
      filters,
    })
    if (!rank) continue

    ranked.push({
      id: String(record._id),
      rank,
      card: toPublicTutorCard(record, stats, match, rank),
    })
  }

  ranked.sort((a, b) => compareSearchCandidates(a, b, filters.sort))

  const page = ranked.slice(offset, offset + filters.limit)
  const nextOffset = offset + filters.limit
  const nextCursor = nextOffset < ranked.length
    ? encodeCursor({ offset: nextOffset, asOf })
    : null

  return {
    items: page.map((entry) => entry.card),
    total: ranked.length,
    nextCursor,
    asOf,
    sort: filters.sort,
  }
}

function liveRecord(record, user) {
  const profile = user && profileOf(user, 'tutor')
  if (!record || !profile) return null
  return { ...record, name: user.name, profile: { coordinates: record.profile?.coordinates, ...profile.toObject() },
    avatar: record.avatar === true ? '/api/tutors/' + record._id + '/portrait' : null }
}

function withDiscovery(record, settings) {
  if (!settings) return record
  const profile = { ...record.profile }
  if ('coordinates' in settings) profile.coordinates = settings.coordinates
  const avatar = settings.photoVersion ? '/api/tutors/' + record._id + '/avatar?v=' + settings.photoVersion : record.avatar
  return { ...record, profile, avatar }
}

export async function getPublicTutor(id) {
  const tutorId = typeof id === 'string' ? id.trim() : ''
  ensure(isObjectIdOrHexString(tutorId), 404, 'Không tìm thấy hồ sơ gia sư.')

  const [record, user, stats] = await Promise.all([
    collection('verification').findOne({ _id: tutorId, status: 'verified' }),
    User.findOne({
      _id: tutorId,
      accountStatus: 'active',
      deletedRoles: { $ne: 'tutor' },
      'tutorIncidents.3': { $exists: false },
    }).select('name role profile otherProfile deletedRoles'),
    collection('tutorStats').findOne({ _id: tutorId }),
  ])

  const current = liveRecord(record, user)
  ensure(current, 404, 'Không tìm thấy hồ sơ gia sư.')
  const settings = await collection('tutorDiscovery').findOne({ _id: tutorId }, { projection: { photo: 0 } })
  const extras = await collection('additionalVerification').find({ owner: tutorId, status: 'verified' },
    { projection: { documents: 1 } }).toArray()
  current.documents = [...(current.documents ?? []), ...extras.flatMap(row => row.documents ?? [])]
  return toPublicTutorDetail(withDiscovery(current, settings), stats)
}
