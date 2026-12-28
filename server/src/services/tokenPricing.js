import { collection, ensure, transaction } from './domain.js'
import { recordAdminAudit } from './adminAudit.js'

export const tokenPackage = Object.freeze({ amount: 300000, quantity: 2, currency: 'VND' })

export async function readTokenPackage(session) {
  const settings = await collection('settings').findOne({ _id: 'tokenPricing' }, { session })
  const unitPrice = settings?.unitPrice ?? tokenPackage.amount / tokenPackage.quantity
  return { ...tokenPackage, unitPrice, amount: unitPrice * tokenPackage.quantity,
    version: settings?.version ?? 0, updatedAt: settings?.updatedAt ?? null }
}

export function updateTokenPricing(body, actorId) {
  ensure(body && Object.keys(body).every(key => ['unitPrice', 'version'].includes(key)), 400, 'Dữ liệu cấu hình không hợp lệ.')
  ensure(Number.isSafeInteger(body.unitPrice) && body.unitPrice >= 0 && body.unitPrice <= 1000000000,
    400, 'Giá mỗi Token phải là số nguyên từ 0 đến 1.000.000.000 VND.')
  ensure(Number.isSafeInteger(body.version) && body.version >= 0, 400, 'Thiếu phiên bản cấu hình.')
  return transaction(async session => {
    const before = await readTokenPackage(session)
    ensure(before.version === body.version, 409, 'Giá đã được người khác cập nhật. Hãy tải lại cấu hình.')
    await collection('settings').updateOne({ _id: 'tokenPricing' }, {
      $set: { unitPrice: body.unitPrice, version: before.version + 1, updatedAt: new Date(), updatedBy: actorId },
    }, { upsert: true, session })
    const after = await readTokenPackage(session)
    await recordAdminAudit({ actorId, targetType: 'payment', targetId: 'tokenPricing',
      action: 'update_token_pricing', reason: 'Cập nhật giá Token', before, after }, session)
    return after
  })
}
