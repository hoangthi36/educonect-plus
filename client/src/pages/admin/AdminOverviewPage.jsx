import ActionMenu from '../../components/ActionMenu.jsx'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Result } from '../../components/Resource.jsx'
import RevenueChart from '../../components/admin/RevenueChart.jsx'
import { useResource } from '../../features/auth/useResource.js'
import { formatAdminDateTime, formatAdminMonth } from '../../utils/adminFormat.js'

const MONTH_CHOICES = ['3', '6', '12', '24']

function AdminOverviewPage() {
  const openAdminDetails = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const rawMonths = searchParams.get('months') || '12'
  const months = MONTH_CHOICES.includes(rawMonths) ? rawMonths : '12'
  const from = searchParams.get('from') || ''
  const to = searchParams.get('to') || ''
  const apiQuery = from && to
    ? 'from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)
    : 'months=' + encodeURIComponent(months)
  const dashboard = useResource('/api/admin/overview?' + apiQuery)

  const changeMonths = (value) => {
    const next = new URLSearchParams(searchParams)
    next.delete('from')
    next.delete('to')
    next.set('months', value)
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="admin-stack admin-overview">
      <div className="admin-toolbar">
        <label className="directory-results__controls">
          <span>Khoảng thống kê</span>
          <select className="sort-select" value={months} onChange={(event) => changeMonths(event.target.value)}>
            {MONTH_CHOICES.map((value) => (
              <option key={value} value={value}>{value} tháng gần nhất</option>
            ))}
          </select>
        </label>
        {dashboard.data && (
          <span className="admin-snapshot">
            Cập nhật: {formatAdminDateTime(dashboard.data.snapshotAt)} · Giờ Việt Nam<br />
            {formatAdminMonth(dashboard.data.range.from)} – {formatAdminMonth(dashboard.data.range.to)}
          </span>
        )}
      </div>
      <Result resource={dashboard} empty={null}>
        {(data) => (
          <>
            <section aria-label="Tổng quan người dùng và hàng chờ chính">
              <div className="dashboard-stats admin-stats">
                <Link className="admin-stat-card" to="/admin/parents">
                  <span>Phụ huynh</span><strong>{data.users.parent.total}</strong>
                  <small>Hoạt động: {data.users.parent.active} · Đã khóa: {data.users.parent.disabled}</small>
                </Link>
                <Link className="admin-stat-card" to="/admin/tutors">
                  <span>Gia sư</span><strong>{data.users.tutor.total}</strong>
                  <small>Hoạt động: {data.users.tutor.active} · Khóa do vi phạm: {data.users.tutor.locked} · Vô hiệu: {data.users.tutor.disabled}</small>
                </Link>
                <Link className="admin-stat-card" to="/admin/verifications">
                  <span>Hồ sơ chờ duyệt</span><strong>{data.counters.pendingVerifications}</strong>
                  <small>Chờ xét duyệt tài liệu</small>
                </Link>
                <Link className="admin-stat-card" to="/admin/cases">
                  <span>Vụ việc mở</span><strong>{data.counters.openCases}</strong>
                  <small>Chờ xử lý hoặc bổ sung</small>
                </Link>
              </div>
              <p className="admin-clients-note">Tổng người dùng (mỗi người tính một lần, không gồm quản trị viên): <strong>{data.users.uniqueClients}</strong></p>
            </section>

            <article className="dashboard-card admin-queue">
              <div className="dashboard-card__heading">
                <h2>Danh sách cần xử lý</h2>
                <span className="neutral-status">{data.queues.length} mục ưu tiên</span>
              </div>
              {data.queues.length > 0 ? (
                <div className="offers-table-wrap">
                  <table className="offers-table mobile-cards">
                    <thead><tr><th>Loại</th><th>Tiêu đề</th><th>Trạng thái</th><th>Thời gian</th><th>Xử lý</th></tr></thead>
                    <tbody>
                      {data.queues.map((item) => (
                        <tr key={item.type + '-' + item.id} data-openable="true" tabIndex={0} aria-label="Xem chi tiết" onClick={event => { if (!event.target.closest('button, a, input, select, textarea, summary')) (() => openAdminDetails(item.to))(event) }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); (() => openAdminDetails(item.to))(event) } }}>
                          <td data-label="Loại">{item.typeLabel}</td>
                          <td data-label="Tiêu đề">{item.title}</td>
                          <td data-label="Trạng thái"><span className="admin-badge">{item.status}</span></td>
                          <td data-label="Thời gian"><time dateTime={item.createdAt ?? undefined}>{formatAdminDateTime(item.createdAt)}</time></td>
                          <td data-label="Xử lý"><ActionMenu label="Thao tác"><Link className="button button--outline button--small" to={item.to}>Xử lý</Link></ActionMenu></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="empty-state">Không có mục chờ nào thuộc phạm vi quyền hiện tại.</p>}
            </article>

            {data.revenue.restricted ? (
              <article className="dashboard-card admin-notice-card">
                <span className="eyebrow">Quyền tài chính</span><h2>Số liệu doanh thu bán Token đang bị ẩn</h2>
                <p>Cần quyền quản lý thanh toán để xem biểu đồ doanh thu và tổng tiền thực thu.</p>
              </article>
            ) : (
              <RevenueChart revenue={data.revenue}
                rangeLabel={formatAdminMonth(data.range.from) + ' – ' + formatAdminMonth(data.range.to)}
                onSelectMonth={(month) => navigate('/admin/tokens?month=' + encodeURIComponent(month))} />
            )}

            <section aria-label="Chỉ số kết nối và chất lượng">
              <h2 className="admin-section-title">Chỉ số trong kỳ</h2>
              <div className="admin-quality-grid">
                <div><span>Xác nhận học trong kỳ</span><strong>{data.quality.confirmedInPeriod}</strong></div>
                <div><span>Lớp đang dạy</span><strong>{data.quality.activeClasses}</strong></div>
                <div><span>Kết thúc trong kỳ</span><strong>{data.quality.endedInPeriod}</strong></div>
                <div><span>Vụ có căn cứ</span><strong>{data.quality.confirmedCasesInPeriod}</strong></div>
                <div><span>Token bồi hoàn</span><strong>{data.quality.refundedTokensInPeriod}</strong></div>
              </div>
            </section>
          </>
        )}
      </Result>
    </div>
  )
}

export default AdminOverviewPage
