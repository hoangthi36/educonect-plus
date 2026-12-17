import mongoose from 'mongoose'

export async function connectDatabase(mongoUri, { maxPoolSize = 10 } = {}) {
  mongoose.set('strictQuery', true)
  await mongoose.connect(mongoUri, {
    maxPoolSize,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 10_000,
  })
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
