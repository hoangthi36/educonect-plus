import mongoose from 'mongoose'
import { migrateLegacyPosts } from '../services/postMigration.js'
import { ensureConnectionPairIndex } from '../services/connectionPairs.js'

export async function connectDatabase(mongoUri, { maxPoolSize = 10 } = {}) {
  mongoose.set('strictQuery', true)
  await mongoose.connect(mongoUri, {
    maxPoolSize,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 10_000,
  })
  await migrateLegacyPosts(mongoose.connection.db)
  const pairs = await ensureConnectionPairIndex(mongoose.connection.db)
  if (pairs.duplicates.length) console.warn('Có cặp kết nối đang hoạt động bị trùng. Chạy server/scripts/auditConnectionPairs.mjs để liệt kê; dữ liệu và Token được giữ nguyên.')
  return mongoose.connection
}

export function getDatabaseClient() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB chưa sẵn sàng để tạo session store.')
  }
  return mongoose.connection.getClient()
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
  }
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1
}
