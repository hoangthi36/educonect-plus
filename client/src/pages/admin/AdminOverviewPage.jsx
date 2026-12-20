import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Result } from '../../components/Resource.jsx'
import RevenueChart from '../../components/admin/RevenueChart.jsx'
import { useResource } from '../../features/auth/useResource.js'

const MONTH_CHOICES = ['3', '6', '12', '24']

function AdminOverviewPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()

  const rawMonths = searchParams.get('months') || '12'
  const months = MONTH_CHOICES.includes(rawMonths) ? rawMonths : '12'
  const from = searchParams.get('from') || ''
  const to = searchParams.get('to') || ''

  const apiQuery = from && to
    ? `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    : `months=${encodeURIComponent(months)}`
  const dashboard = useResource(`/api/admin/dashboard?${apiQuery}`)

  const changeMonths = (value) => {
    const next = new URLSearchParams(searchParams)
    next.delete('from')
    next.delete('to')
    next.set('months', value)
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <label className="directory-results__controls">
          <span>Khoảng thống kê</span>
          <select
            className="sort-select"
            value={months}
            onChange={(event) => changeMonths(event.target.value)}
          >
            {MONTH_CHOICES.map((value) => (
              <option key={value} value={value}>{value} tháng gần nhất</option>
            ))}
          </select>
        </label>
        {dashboard.data && (
          <span className="admin-snapshot">
            Mốc chụp: {new Date(dashboard.data.snapshotAt).toLocaleString('vi-VN')} ·{' '}
            {dashboard.data.range.timezone} ({dashboard.data.range.from} → {dashboard.data.range.to})
          </span>
        )}
      </div>

      <Result resource={dashboard} empty={null}>
        {(data) => (
          <>
            <section aria-label="Tổng quan người dùng và hàng chờ chính">
              <div className="dashboard-stats admin-stats">
                <Link className="admin-stat-card" to="/admin/parents">
                  <span>Phụ huynh</span>
                  <strong>{data.users.parent.total}</strong>
                  <small>Hoạt động: {data.users.parent.active} · Đã khóa: {data.users.parent.disabled}</small>
                </Link>
                <Link className="admin-stat-card" to="/admin/tutors">
                  <span>Gia sư</span>
                  <strong>{data.users.tutor.total}</strong>
                  <small>
                    Hoạt động: {data.users.tutor.active} · Khóa 4 vụ: {data.users.tutor.locked} · Vô hiệu: {data.users.tutor.disabled}
                  </small>
                </Link>
                <Link className="admin-stat-card" to="/admin/verifications">
                  <span>Hồ sơ chờ duyệt</span>
                  <strong>{data.counters.pendingVerifications}</strong>
                  <small>Chờ xét duyệt tài liệu</small>
                </Link>
                <Link className="admin-stat-card" to="/admin/cases">
                  <span>Vụ việc mở</span>
                  <strong>{data.counters.openCases}</strong>
                  <small>Chờ xử lý hoặc bổ sung</small>
                </Link>
              </div>
              <p className="admin-clients-note">
                Tổng tài khoản Client duy nhất (không trùng người hai vai trò, loại trừ admin):{' '}
                <strong>{data.users.uniqueClients}</strong>
              </p>
            </section>

            {data.revenue.restricted ? (
              <article className="dashboard-card admin-notice-card">
                <span className="eyebrow">Quyền tài chính</span>
                <h2>Số liệu doanh thu bán Token đang bị ẩn</h2>
                <p>
                  Cần quyền <code>{data.revenue.requiredPermission}</code> để xem biểu đồ doanh thu và tổng tiền thực thu.
                </p>
              </article>
            ) : (
              <RevenueChart
                revenue={data.revenue}
                rangeLabel={`${data.range.from} → ${data.range.to}`}
                onSelectMonth={(month) => navigate(`/admin/tokens?month=${encodeURIComponent(month)}`)}
              />
            )}

            <article className="dashboard-card">
              <div className="dashboard-card__heading">
                <h2>Danh sách chờ theo thời gian</h2>
                <span className="neutral-status">{data.queues.length} mục ưu tiên</span>
              </div>
              {data.queues.length > 0 ? (
                <div className="offers-table-wrap">
                  <table className="offers-table mobile-cards">
                    <thead>
                      <tr>
                        <th>Loại</th>
                        <th>Mã / Tiêu đề</th>
                        <th>Trạng thái</th>
                        <th>Người xử lý</th>
                        <th>Thời gian</th>
                        <th>Tác vụ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.queues.map((item) => (
                        <tr key={`${item.type}-${item.id}`}>
                          <td data-label="Loại">{item.typeLabel}</td>
                          <td data-label="Mã / Tiêu đề">{item.title}</td>
                          <td data-label="Trạng thái">{item.status}</td>
                          <td data-label="Người xử lý">{item.assignee || 'Chưa nhận'}</td>
                          <td data-label="Thời gian">{item.createdAt ? new Date(item.createdAt).toLocaleString('vi-VN') : '—'}</td>
                          <td data-label="Tác vụ">
                            <Link className="text-link" to={item.to}>{item.nextAction || 'Mở'}</Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="empty-state">Không có mục chờ nào thuộc phạm vi quyền hiện tại.</p>
              )}
            </article>

            <section aria-label="Chỉ số kết nối và chất lượng">
              <div className="admin-quality-grid">
                <div>
                  <span>Xác nhận học trong kỳ</span>
                  <strong>{data.quality.confirmedInPeriod}</strong>
                </div>
                <div>
                  <span>Lớp đang dạy</span>
                  <strong>{data.quality.activeClasses}</strong>
                </div>
                <div>
                  <span>Kết thúc trong kỳ</span>
                  <strong>{data.quality.endedInPeriod}</strong>
                </div>
                <div>
                  <span>Vụ có căn cứ</span>
                  <strong>{data.quality.confirmedCasesInPeriod}</strong>
                </div>
                <div>
                  <span>Token bồi hoàn</span>
                  <strong>{data.quality.refundedTokensInPeriod}</strong>
                </div>
              </div>
            </section>
          </>
        )}
      </Result>
    </div>
  )
}

export default AdminOverviewPage
