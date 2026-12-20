import { useAuth } from './AuthContext.jsx'
import { useResource } from './useResource.js'

export function useTutorAccess() {
  const { user } = useAuth()
  const tutor = user?.role === 'tutor'
  const { data, error } = useResource(tutor && !user.tutorLocked ? '/api/verification' : null)
  if (!tutor || data?.current?.status === 'verified') return null
  if (user.tutorLocked) return 'Xem hạn chế tài khoản'
  if (error) return 'Kiểm tra lại trạng thái xác minh'
  if (!data) return 'Đang kiểm tra xác minh…'
  if (data.current?.status === 'pending') return 'Hồ sơ đang chờ duyệt'
  return 'Xác minh gia sư để đăng bài và kết nối'
}
