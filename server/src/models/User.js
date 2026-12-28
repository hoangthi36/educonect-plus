import mongoose from 'mongoose'

const offer = new mongoose.Schema({
  subject: String, level: String, fee: Number, minutes: Number, availability: String,
}, { _id: false })

const profileSchema = new mongoose.Schema(
  {
    displayName: String, ward: String, birthYear: Number, address: String,
    occupation: String, institution: String, degree: String, major: String,
    experience: String, method: String, achievements: String,
    offers: { type: [offer], default: undefined },
    phone: { type: String, default: '', maxlength: 100 },
    location: { type: String, default: '', maxlength: 100 },
    headline: { type: String, default: '', maxlength: 160 },
    subjects: { type: [String], default: [] },
    sessionFee: { type: Number, default: null, min: 150000, max: 250000 },
    sessionDurationMinutes: { type: Number, default: null, min: 30, max: 240 },
    verificationStatus: {
      type: String,
      enum: ['unverified'],
      default: 'unverified',
      immutable: true,
    },
  },
  { _id: false },
)

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    emailNormalized: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    emailVerifiedAt: Date,
    registrationPending: { type: Boolean, default: false },
    emailVerification: {
      type: new mongoose.Schema({
        challengeId: String,
        digest: String,
        expiresAt: Date,
        resendAt: Date,
        attempts: Number,
      }, { _id: false }),
      select: false,
    },
    role: { type: String, required: true, enum: ['parent', 'tutor', 'admin'], immutable: true },
    accountStatus: {
      type: String,
      enum: ['active', 'disabled'],
      default: 'active',
    },
    profile: { type: profileSchema, default: () => ({}) },
    // Original role keeps its existing profile. Only the second Client role needs another slot.
    otherProfile: profileSchema,
    adminPermissions: { type: [String], default: [] },
    tutorIncidents: { type: [String], default: [] },
    deletedRoles: { type: [String], enum: ['parent', 'tutor'], default: [] },
    roleDeletions: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    resetDigest: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    sessionVersion: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    minimize: false,
  },
)

userSchema.index({ 'emailVerification.challengeId': 1 }, { unique: true, sparse: true })

const User = mongoose.models.User || mongoose.model('User', userSchema)

export default User
