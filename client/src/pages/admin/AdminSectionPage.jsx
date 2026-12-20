import AdminSupportPage from './AdminSupportPage.jsx'
import AdminConnectionsPage from './AdminConnectionsPage.jsx'
import { Link, useSearchParams } from 'react-router-dom'
import AccountControl from '../../features/AccountControl.jsx'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import Verification from '../../features/Verification.jsx'
import { getAdminSectionMeta, hasAdminPermission } from '../../utils/adminNav.js'
import { Ledger } from '../TutorCreditsPage.jsx'
import AdminAuditPage from './AdminAuditPage.jsx'
import AdminCasesPage from './AdminCasesPage.jsx'
import AdminPoliciesPage from './AdminPoliciesPage.jsx'
import AdminPostsPage from './AdminPostsPage.jsx'
import AdminRefundsPage from './AdminRefundsPage.jsx'

const PENDING_DESCRIPTIONS = Object.freeze({
  posts: 'Quản lý bài đăng phụ huynh và gia sư (tab theo loại, duyệt, ẩn, xóa mềm và khôi phục) sẽ được triển khai ở Tác vụ 3.',
  refunds: 'Hàng chờ bồi hoàn Token và đối soát giao dịch 2 bên sẽ được triển khai cùng Tác vụ 5.',
  cases: 'Xử lý tố cáo, khiếu nại, bằng chứng và đảo quyết định theo UC10.7–10.8 sẽ được triển khai ở Tác vụ 5.',
  'report-policies': 'Danh mục lý do tố cáo có phiên bản (nháp, công bố, ngừng áp dụng) sẽ được triển khai ở Tác vụ 4.',
  audit: 'Nhật ký thao tác quản trị tổng hợp (đã lọc dữ liệu nhạy cảm) sẽ được triển khai ở Tác vụ 6.',
})

function AdminSectionPage({ section }) {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const month = searchParams.get('month') || ''

  if (section === 'not-found') {
    return (
      <article className="dashboard-card admin-notice-card">
        <span className="eyebrow">404 · Quản trị</span>
        <h2>Đường dẫn quản trị này chưa tồn tại</h2>
        <p>Hãy quay lại trang tổng quan quản trị hoặc chọn mục hợp lệ trong thanh điều hướng.</p>
        <Link className="button button--primary button--small" to="/admin">
          Về tổng quan quản trị
        </Link>
      </article>
    )
  }

  const meta = getAdminSectionMeta(section)
  if (!meta || !hasAdminPermission(user?.permissions, meta.permission)) {
    return (
      <article className="dashboard-card admin-notice-card" role="alert">
        <span className="eyebrow">403 · Sai quyền truy cập</span>
        <h2>Bạn chưa được cấp quyền mở mục {meta?.label || 'này'}</h2>
        <p>
          Thao tác yêu cầu quyền nội bộ <code>{meta?.permission}</code> trong <code>adminPermissions</code>.
          Tài khoản hiện tại chỉ mở được các mục có trong menu bên trái.
        </p>
        <Link className="button button--outline button--small" to="/admin">
          Về tổng quan quản trị
        </Link>
      </article>
    )
  }

  if (section === 'parents' || section === 'tutors') {
    return (
      <div className="admin-stack">
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <h2>{section === 'parents' ? 'Phạm vi phụ huynh' : 'Phạm vi gia sư'}</h2>
            <span className="neutral-status">Quyền: accounts</span>
          </div>
          <p>
            Tra cứu tài khoản Client theo mã, họ tên hoặc email chính xác; khóa/mở tài khoản kèm lý do và phiên bản.
            Danh sách phân trang và thêm/sửa chi tiết theo vai trò sẽ tiếp tục mở rộng trên nền API quản lý tài khoản.
          </p>
        </article>
        <AccountControl />
      </div>
    )
  }

  if (section === 'verifications') {
    return <Verification admin />
  }

  if (section === 'support') return <AdminSupportPage />
  if (section === 'connections') return <AdminConnectionsPage />
  if (section === 'posts') {
    return <AdminPostsPage />
  }

  if (section === 'report-policies') {
    return <AdminPoliciesPage />
  }

  if (section === 'cases') {
    return <AdminCasesPage />
  }

  if (section === 'refunds') {
    return <AdminRefundsPage />
  }

  if (section === 'audit') {
    return <AdminAuditPage />
  }

  if (section === 'tokens') {
    const validMonth = /^\d{4}-\d{2}$/.test(month)
    return (
      <div className="admin-stack">
        {validMonth && (
          <div className="form-message form-message--success" role="status">
            Đang mở từ biểu đồ tháng <strong>{month}</strong> — bộ lọc sổ theo tháng sẽ tiếp tục mở rộng trên API đối soát.{' '}
            <Link className="text-link" to="/admin/tokens">Xem tất cả</Link>
          </div>
        )}
        <Ledger audit />
      </div>
    )
  }

  return (
    <article className="dashboard-card admin-notice-card">
      <span className="eyebrow">Chưa triển khai · Quyền: {meta.permission}</span>
      <h2>{meta.label}</h2>
      <p>{PENDING_DESCRIPTIONS[section] || 'Mục này đang chờ triển khai API và giao diện thật.'}</p>
    </article>
  )
}

export default AdminSectionPage
