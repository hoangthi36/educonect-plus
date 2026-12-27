import { useState } from 'react'
import { formatAdminMonth } from '../../utils/adminFormat.js'

const formatMoney = (value) => `${new Intl.NumberFormat('vi-VN').format(value)} VNĐ`
const formatBarValue = (value) => value >= 1000
  ? `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value / 1000)}k`
  : new Intl.NumberFormat('vi-VN').format(value)

function RevenueChart({ revenue, rangeLabel, onSelectMonth }) {
  const allMonths = Array.isArray(revenue?.series)
    ? [...revenue.series].sort((a, b) => a.month.localeCompare(b.month)) : []
  const transactionMonths = allMonths.filter(item => item.orderCount > 0)
  const firstMonthIndex = allMonths.findIndex(item => item.orderCount > 0)
  const series = firstMonthIndex < 0 ? [] : allMonths.slice(firstMonthIndex, firstMonthIndex + 12)
  const showChart = transactionMonths.length > 1
  const singleMonth = transactionMonths.length === 1 ? transactionMonths[0] : null
  const maxAmount = Math.max(...series.map((item) => item.amount), 1)
  const [activeMonth, setActiveMonth] = useState(null)
  const activeItem = series.find((item) => item.month === activeMonth && item.orderCount > 0)
    ?? series.findLast(item => item.orderCount > 0) ?? null
  const simulated = revenue.simulated === true || revenue.sandbox === true

  return (
    <article className="dashboard-card revenue-chart">
      <div className="revenue-chart__header">
        <div>
          <span className="eyebrow">Doanh thu bán Token · {rangeLabel}</span>
          {simulated && <span className="admin-badge admin-badge--simulated">Giả lập</span>}
          <h2>{formatMoney(revenue.totalAmount ?? 0)}</h2>
          <p>{revenue.totalOrders ?? 0} đơn đã xác nhận trong kỳ</p>
        </div>
        {showChart && activeItem && (
          <div className="revenue-tooltip" role="status" aria-live="polite">
            <strong>Tháng {formatAdminMonth(activeItem.month)}</strong>
            <span>{formatMoney(activeItem.amount)} · {activeItem.orderCount} đơn thành công</span>
          </div>
        )}
        {singleMonth && (
          <div className="revenue-single-month">
            <strong>Tháng {formatAdminMonth(singleMonth.month)}</strong>
            <button type="button" className="button button--primary" onClick={() => onSelectMonth(singleMonth.month)}>
              Mở giao dịch
            </button>
          </div>
        )}
      </div>

      <p className="admin-integration-note" role="note">Chỉ tính đơn đã xác nhận (đang giả lập)</p>

      {showChart && (
        <div className="revenue-chart__scroll">
          <div
            className="revenue-bars"
            style={{ '--months': Math.max(series.length, 1) }}
            role="list"
            aria-label="Biểu đồ doanh thu bán Token theo tháng"
          >
            {series.map((item) => {
              const percent = item.amount > 0 ? Math.max((item.amount / maxAmount) * 100, 6) : 0
              const title = `Tháng ${formatAdminMonth(item.month)}: ${formatMoney(item.amount)} (${item.orderCount} đơn)`
              const label = (
                <span className="revenue-bar__label">
                  <span className="revenue-bar__label-full">{formatAdminMonth(item.month)}</span>
                  <span className="revenue-bar__label-short">{item.month.slice(5)}</span>
                </span>
              )
              if (item.orderCount === 0 || item.amount === 0) {
                return <div key={item.month} className="revenue-bar revenue-bar--empty" role="listitem" aria-label={title}>{label}</div>
              }
              return (
                <button
                  key={item.month}
                  type="button"
                  role="listitem"
                  className={`revenue-bar${activeItem?.month === item.month ? ' is-selected' : ''}`}
                  title={title}
                  aria-label={`${title}. Nhấn để xem giao dịch tháng này`}
                  onMouseEnter={() => setActiveMonth(item.month)}
                  onFocus={() => setActiveMonth(item.month)}
                  onClick={() => onSelectMonth(item.month)}
                >
                  <span className="revenue-bar__value">
                    {formatBarValue(item.amount)}
                  </span>
                  <span className="revenue-bar__track" aria-hidden="true">
                    <span
                      className="revenue-bar__fill"
                      style={{ height: `${percent}%` }}
                    />
                  </span>
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      )}
      {showChart && allMonths.length - firstMonthIndex > 12 && (
        <p className="muted">Biểu đồ hiển thị tối đa 12 tháng từ tháng có giao dịch đầu tiên trong kỳ.</p>
      )}

      <details className="ranking-info revenue-table-details" open={transactionMonths.length === 0}>
        <summary>Chi tiết theo tháng</summary>
        {transactionMonths.length === 0 ? <p className="empty-state">Chưa có giao dịch</p> : (
          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards">
              <thead>
                <tr>
                  <th>Tháng</th>
                  <th>Số đơn thành công</th>
                  <th>Doanh thu thuần (VNĐ)</th>
                  <th>Tra cứu</th>
                </tr>
              </thead>
              <tbody>
                {transactionMonths.map((item) => (
                  <tr key={item.month}>
                    <td data-label="Tháng">{formatAdminMonth(item.month)}</td>
                    <td data-label="Số đơn thành công">{item.orderCount}</td>
                    <td data-label="Doanh thu thuần (VNĐ)">{formatMoney(item.amount)}</td>
                    <td>
                      <button
                        type="button"
                        className="button button--outline button--small"
                        onClick={() => onSelectMonth(item.month)}
                      >
                        Mở giao dịch
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </article>
  )
}

export default RevenueChart
