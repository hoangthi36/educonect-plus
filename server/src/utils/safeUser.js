export function rolesOf(user) {
  const roles=user.role==='admin'||!user.otherProfile?[user.role]:[user.role,user.role==='parent'?'tutor':'parent']
  return roles.filter(role=>!user.deletedRoles?.includes(role))
}

export function profileOf(user, role) {
  if (!rolesOf(user).includes(role)) return null
  return role === user.role ? user.profile : user.otherProfile
}

export function toSafeUser(user, role = user.role) {
  const profile = profileOf(user, role)
  return {
    id: user.id, name: user.name, email: user.emailNormalized,
    role, roles: rolesOf(user), accountStatus: user.accountStatus,
    permissions: role === 'admin' ? user.adminPermissions : [],
    tutorLocked: role === 'tutor' && user.tutorIncidents.length >= 4,
    profile: {
      subjects: [], sessionFee: null, sessionDurationMinutes: null, offers: [],
      ...profile?.toObject(),
    },
    createdAt: user.createdAt, updatedAt: user.updatedAt,
  }
}
