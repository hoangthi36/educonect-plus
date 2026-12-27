import mongoose from 'mongoose'
import { loadRootEnv } from '../src/config/env.js'
import { listDuplicateConnectionPairs } from '../src/services/connectionPairs.js'

loadRootEnv()
if (!process.env.MONGODB_URI) throw new Error('Thiếu MONGODB_URI.')
try {
  // Read only: no migrations, index creation, connection deletion or Token posting.
  await mongoose.connect(process.env.MONGODB_URI)
  console.log(JSON.stringify(await listDuplicateConnectionPairs(mongoose.connection.db), null, 2))
} finally { await mongoose.disconnect() }
