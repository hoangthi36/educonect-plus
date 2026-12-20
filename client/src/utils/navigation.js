export function canBrowseTutors(role) {
  return role !== 'tutor'
}

export function getPrimaryNavItems(role) {
  if (role === 'tutor') {
    return [
      { label: 'Khám phá', to: '/' },
      { label: 'Nhu cầu học', to: '/posts' },
      { label: 'Kết nối', to: '/connections' },
      { label: 'Token', to: '/tutor/credits' },
    ]
  }

  if (role === 'parent') {
    return [
      { label: 'Khám phá', to: '/' },
      { label: 'Tìm gia sư', to: '/tutors' },
      { label: 'Bảng tin', to: '/posts' },
      { label: 'Kết nối', to: '/connections' },
    ]
  }

  return [
    { label: 'Khám phá', to: '/' },
    { label: 'Tìm gia sư', to: '/tutors' },
    { label: 'Bảng tin', to: '/posts' },
  ]
}

export function getFooterExploreLinks(role) {
  if (role === 'tutor') {
    return [
      { label: 'Nhu cầu học', to: '/posts' },
      { label: 'Kết nối', to: '/connections' },
      { label: 'Token & giao dịch', to: '/tutor/credits' },
    ]
  }

  return [
    { label: 'Tìm gia sư', to: '/tutors' },
    { label: 'Bảng tin', to: '/posts' },
    { label: 'Cách hoạt động', to: '/#how-it-works' },
  ]
}
