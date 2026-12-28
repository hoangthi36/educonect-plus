// Only the account administration service can inspect archived roles for restoration.
export function assignedRolesOf(user) {
  if (!user) return []
  if (user.role === 'admin' || !user.otherProfile) return [user.role]
  return [user.role, user.role === 'parent' ? 'tutor' : 'parent']
}

export function rolesOf(user) {
  return assignedRolesOf(user).filter(role => !user.deletedRoles?.includes(role))
}

export function activeRolesOf(user) {
  return user ? rolesOf(user) : []
}

export function profileOf(user, role) {
  if (!rolesOf(user).includes(role)) return null
  return role === user.role ? user.profile : user.otherProfile
}

export function toSafeUser(user, role = user.role) {
  const profile = profileOf(user, role)
  return {
    id: user.id, name: user.name, email: user.emailNormalized,
    emailVerified: Boolean(user.emailVerifiedAt),
    role, roles: activeRolesOf(user), accountStatus: user.accountStatus,
    permissions: role === 'admin' ? user.adminPermissions : [],
    tutorLocked: role === 'tutor' && user.tutorIncidents.length >= 4,
    profile: {
      subjects: [], sessionFee: null, sessionDurationMinutes: null, offers: [],
      ...profile?.toObject(),
    },
    createdAt: user.createdAt, updatedAt: user.updatedAt,
  }
}
