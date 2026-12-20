import { Link } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { getAdminSectionMeta, hasAdminPermission } from '../../utils/adminNav.js'
import AdminAccountsPage from './AdminAccountsPage.jsx'
import AdminAuditPage from './AdminAuditPage.jsx'
import AdminCasesPage from './AdminCasesPage.jsx'
import AdminConnectionsPage from './AdminConnectionsPage.jsx'
import AdminPoliciesPage from './AdminPoliciesPage.jsx'
import AdminPostsPage from './AdminPostsPage.jsx'
import AdminRefundsPage from './AdminRefundsPage.jsx'
import AdminSupportPage from './AdminSupportPage.jsx'
import AdminTokensPage from './AdminTokensPage.jsx'
import AdminVerificationsPage from './AdminVerificationsPage.jsx'

function AdminSectionPage({ section }) {
  const { user } = useAuth()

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
    return <AdminAccountsPage key={section} role={section === 'parents' ? 'parent' : 'tutor'} />
  }

  if (section === 'verifications') {
    return <AdminVerificationsPage />
  }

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

  if (section === 'connections') {
    return <AdminConnectionsPage />
  }

  if (section === 'tokens') {
    return <AdminTokensPage />
  }

  if (section === 'support') {
    return <AdminSupportPage />
  }

  return (
    <article className="dashboard-card admin-notice-card">
      <span className="eyebrow">404 · Quản trị</span>
      <h2>Đường dẫn quản trị này chưa tồn tại</h2>
      <Link className="button button--primary button--small" to="/admin">
        Về tổng quan quản trị
      </Link>
    </article>
  )
}

export default AdminSectionPage
