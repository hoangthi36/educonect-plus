import AccountControl from '../features/AccountControl.jsx'
import TeachingPanel from '../features/TeachingPanel.jsx'
import { Ledger } from './TutorCreditsPage.jsx'
import Verification from '../features/Verification.jsx'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../features/auth/api.js'
import { roleLabels, useAuth } from '../features/auth/AuthContext.jsx'

const formatVnd = (value) => `${new Intl.NumberFormat('vi-VN').format(value)} VNĐ/buổi`

function AdminSummary() {
  const [state, setState] = useState({ loading: true, data: null, error: '' })

  useEffect(() => {
    let active = true
    apiRequest('/api/admin/summary')
      .then((payload) => active && setState({ loading: false, data: payload.users, error: '' }))
      .catch((error) => active && setState({ loading: false, data: null, error: error.message }))
    return () => { active = false }
  }, [])

  if (state.loading) return <p>Đang tải thống kê tài khoản…</p>
  if (state.error) return <p className="form-message form-message--error">{state.error}</p>

  return (
    <div className="dashboard-stats">
      <div><span>Tổng tài khoản</span><strong>{state.data.total}</strong><small>Dữ liệu MongoDB thật</small></div>
      <div><span>Phụ huynh</span><strong>{state.data.parent}</strong><small>Tài khoản đăng ký</small></div>
      <div><span>Gia sư</span><strong>{state.data.tutor}</strong><small>Tài khoản đăng ký</small></div>
    </div>
  )
}

function RealDashboardPage({ role }) {
  const { user } = useAuth()
  const isParent = role === 'parent'
  const isTutor = role === 'tutor'
  const isAdmin = role === 'admin'

  return (
    <section className="account-page">
      <div className="container account-page__inner">
        <div className="account-page__heading">
          <div>
            <span className="eyebrow">Tổng quan tài khoản</span>
            <h1>Xin chào, {user.name}</h1>
            <p>Vai trò hiện tại: <strong>{roleLabels[user.role]}</strong>.</p>
          </div>
          <div className="dashboard-actions">
            <Link className="button button--outline" to="/account/profile">Chỉnh sửa hồ sơ</Link>
            {!isAdmin && <Link className="button button--primary" to="/connections">Kết nối và tin nhắn</Link>}
          </div>
        </div>

        {isAdmin && <AdminSummary />}
        {isAdmin && user.permissions.includes('accounts') && <AccountControl />}
        {isAdmin && user.permissions.includes('tokens') && <Ledger audit />}
        {isTutor && !user.tutorLocked && <Verification />}
        {isAdmin && user.permissions.includes('verification') && <Verification admin />}

        <div className="real-dashboard-grid">
          <article className="dashboard-card">
            <div className="dashboard-card__heading"><h2>Trạng thái tài khoản</h2><span className="neutral-status">Đang hoạt động</span></div>
            <dl className="need-summary">
              <div><dt>Email</dt><dd>{user.email}</dd></div>
              <div><dt>Vai trò</dt><dd>{roleLabels[user.role]}</dd></div>
              {user.tutorLocked && <div><dt>Hạn chế</dt><dd>Vai trò gia sư đã bị khóa</dd></div>}
              {isTutor && user.profile.offers.map((row, i) => <div key={i}>
                <dt>{row.subject} · {row.level}</dt><dd>{formatVnd(row.fee)} · {row.minutes} phút</dd>
              </div>)}
              {isTutor && !user.profile.offers.length && (
                <>
                  <div><dt>Học phí</dt><dd>{user.profile?.sessionFee ? formatVnd(user.profile.sessionFee) : 'Chưa cập nhật'}</dd></div>
                  <div><dt>Thời lượng</dt><dd>{user.profile?.sessionDurationMinutes ? `${user.profile.sessionDurationMinutes} phút/buổi` : 'Chưa cập nhật'}</dd></div>
                </>
              )}
            </dl>
          </article>

          {isParent && (
            <article className="dashboard-card">
              <span className="eyebrow">Phụ huynh</span>
              <h2>Trao đổi với gia sư</h2>
              <p>Phụ huynh không nạp Token hoặc đặt cọc. Mở Kết nối để xem gia sư đã xác minh.</p>
              <Link className="button button--primary button--small" to="/tutors">Tìm gia sư</Link>
            </article>
          )}

          {isTutor && (
            <article className="dashboard-card">
              <span className="eyebrow">Quản lý Token</span>
              <h2>Sổ giao dịch</h2>
              <p>Kiểm tra số dư, khoản đang giữ và lịch sử theo mã kết nối.</p>
              <Link className="button button--outline button--small" to="/tutor/credits">Xem trạng thái Token</Link>
            </article>
          )}

          {isAdmin && (
            <article className="dashboard-card">
              <span className="eyebrow">RBAC thật</span>
              <h2>Quyền quản trị</h2>
              <p>Các chức năng hiển thị theo quyền đã cấp cho tài khoản nội bộ.</p>
            </article>
          )}
        </div>
        {!isAdmin && <TeachingPanel />}
      </div>
    </section>
  )
}

export default RealDashboardPage
