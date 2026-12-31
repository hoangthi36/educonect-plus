import Resource from '../components/Resource.jsx'
import Classes from '../features/Classes.jsx'
import Verification from '../features/Verification.jsx'
import { Link } from 'react-router-dom'
import { roleLabels, useAuth } from '../features/auth/AuthContext.jsx'

const formatVnd = (value) => `${new Intl.NumberFormat('vi-VN').format(value)} VNĐ/buổi`

function RealDashboardPage({ role }) {
  const { user } = useAuth()
  const isParent = role === 'parent'
  const isTutor = role === 'tutor'

  return (
    <section className={'account-page' + (isTutor ? ' onboarding-page' : '')}>
      <div className="container account-page__inner">
        {isTutor && !user.tutorLocked && <div id="verification"><Verification /></div>}
        <div className="account-page__heading">
          <div>
            <span className="eyebrow">Tổng quan</span>
            <h1>Xin chào, {user.name}</h1>
            <p><strong>{roleLabels[user.role]}</strong>.</p>
          </div>
          <Link className="button button--outline" to="/account/profile">{user.tutorLocked?'Thông tin tài khoản':'Chỉnh sửa hồ sơ'}</Link>
        </div>

        {user.tutorLocked ? <article className="dashboard-card">
          <h2>Vai trò gia sư bị khóa</h2>
          <p>Đã có ít nhất 4 vụ riêng biệt được xác nhận. Bạn có thể xem kết luận, gửi giải trình hoặc khiếu nại trong mục hỗ trợ.</p>
          <Link className="button button--outline" to="/support">Xem vụ việc và liên hệ hỗ trợ</Link>
        </article> : <>
        <article className="dashboard-card"><Resource path="/api/connections" empty={null}>{({items})=>
          <Link to="/connections">Yêu cầu cần trả lời · {items.filter(c=>c.status==='pending' && c.senderId!==user.id).length}</Link>}</Resource>
          {isParent && <Resource path="/api/posts/mine?status=published" empty={null}>{({total})=><Link to="/posts?tab=mine&status=published">Nhu cầu đang hiển thị · {total}</Link>}</Resource>}
          {isTutor && <Resource path="/api/tokens" empty={null}>{({wallet})=><p>Khả dụng {wallet.available} · Đang giữ {wallet.held} Token</p>}</Resource>}
        </article>
        <Classes/>
        <Link className="text-link" to="/connections#reviews">Đánh giá định kỳ, phản ánh và bồi hoàn</Link>
        </>}
        <article className="dashboard-card" id="notifications"><h2>Thông báo</h2><Resource path="/api/teaching/notifications" empty="Chưa có thông báo.">{({items})=>items.map(n=><p key={n._id}>{new Date(n.createdAt).toLocaleString("vi-VN")} · {n.type==='supportReply'?'Đã có phản hồi hỗ trợ':n.type==='supportDone'?'Đã hoàn thành yêu cầu hỗ trợ':n.type} · {n.reference}</p>)}</Resource></article>

        <div className="real-dashboard-grid">
          <article className="dashboard-card">
            <div className="dashboard-card__heading"><h2>Trạng thái tài khoản</h2><span className="neutral-status">{user.tutorLocked?'Hạn chế vai trò':'Đang hoạt động'}</span></div>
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
              <span className="eyebrow">Token</span>
              <h2>Sổ giao dịch</h2>
              <p>Kiểm tra số dư, khoản đang giữ và lịch sử theo mã kết nối.</p>
              <Link className="button button--outline button--small" to="/tutor/credits">Xem trạng thái Token</Link>
            </article>
          )}


        </div>
      </div>
    </section>
  )
}

export default RealDashboardPage
