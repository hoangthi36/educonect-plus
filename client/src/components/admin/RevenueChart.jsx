import { useState } from 'react'

const formatMoney = (value) => `${new Intl.NumberFormat('vi-VN').format(value)} VNĐ`

function RevenueChart({ revenue, rangeLabel, onSelectMonth }) {
  const series = Array.isArray(revenue?.series) ? revenue.series : []
  const maxAmount = Math.max(...series.map((item) => item.amount), 1)
  const [activeMonth, setActiveMonth] = useState(null)
  const activeItem = series.find((item) => item.month === activeMonth) ?? series.at(-1) ?? null

  return (
    <article className="dashboard-card revenue-chart">
      <div className="revenue-chart__header">
        <div>
          <span className="eyebrow">Doanh thu bán Token · {rangeLabel}</span>
          <h2>{formatMoney(revenue.totalAmount ?? 0)}</h2>
          <p>{revenue.totalOrders ?? 0} đơn thanh toán đã xác thực trong kỳ</p>
        </div>
        {activeItem && (
          <div className="revenue-tooltip" role="status" aria-live="polite">
            <strong>Tháng {activeItem.label}</strong>
            <span>{formatMoney(activeItem.amount)} · {activeItem.orderCount} đơn thành công</span>
          </div>
        )}
      </div>

      {revenue.integrationStatus?.message && (
        <p className="admin-integration-note" role="note">
          {revenue.integrationStatus.message}
        </p>
      )}

      <div className="revenue-chart__scroll">
        <div
          className="revenue-bars"
          style={{ '--months': Math.max(series.length, 1) }}
          role="list"
          aria-label="Biểu đồ doanh thu bán Token theo tháng"
        >
          {series.map((item) => {
            const percent = item.amount > 0 ? Math.max((item.amount / maxAmount) * 100, 6) : 0
            const title = `Tháng ${item.label}: ${formatMoney(item.amount)} (${item.orderCount} đơn)`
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
                  {item.amount > 0 ? `${Math.round(item.amount / 1000)}k` : '0'}
                </span>
                <span className="revenue-bar__track" aria-hidden="true">
                  <span
                    className="revenue-bar__fill"
                    style={{ height: `${percent}%` }}
                  />
                </span>
                <span className="revenue-bar__label">{item.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <details className="ranking-info revenue-table-details">
        <summary>Bảng số liệu thay thế</summary>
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
              {series.map((item) => (
                <tr key={item.month}>
                  <td data-label="Tháng">{item.label}</td>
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
      </details>
    </article>
  )
}

export default RevenueChart
