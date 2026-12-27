import { useEffect, useRef, useState } from 'react'
import { apiRequest } from '../features/auth/api.js'
import { useAuth } from '../features/auth/AuthContext.jsx'

const MAX_EVIDENCE_BYTES = 3 * 1024 * 1024
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'application/pdf'])

function createItem(reasonCode = '') {
  return {
    reasonCode,
    description: '',
    evidenceRef: '',
    evidenceFiles: [],
  }
}

function formatApiError(error, fallback) {
  if (!error) return fallback
  const fields = error.fields && typeof error.fields === 'object'
    ? Object.values(error.fields).filter(Boolean)
    : []
  if (fields.length > 0) return `${error.message || fallback} (${fields[0]})`
  return error.message || fallback
}

function ReportModal({ contextType, contextId, targetName = '', onClose, onSubmitted }) {
  const { user, mutate, upload } = useAuth()
  const requestIdRef = useRef(crypto.randomUUID())

  const [policy, setPolicy] = useState({ loading: true, error: '', reasons: [] })
  const [occurredAt, setOccurredAt] = useState('')
  const [items, setItems] = useState([createItem()])
  const [uploadingIdx, setUploadingIdx] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    apiRequest('/api/reports/policy', {
      signal: controller.signal,
      headers: user ? { 'x-active-role': user.role } : {},
    })
      .then((payload) => {
        if (controller.signal.aborted) return
        const reasons = payload.reasons ?? []
        setPolicy({ loading: false, error: '', reasons })
        setItems((cur) => cur.map((item) => (
          item.reasonCode ? item : { ...item, reasonCode: reasons[0]?.code || '' }
        )))
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setPolicy({ loading: false, error: err.message || 'Không thể tải danh mục lý do.', reasons: [] })
      })

    return () => controller.abort()
  }, [user])

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  const handleFileChange = async (idx, event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy || uploadingIdx !== -1) return

    if (!ALLOWED_MIMES.has(file.type)) {
      setError('Chỉ hỗ trợ ảnh JPG, PNG hoặc tệp PDF.')
      return
    }
    if (file.size > MAX_EVIDENCE_BYTES) {
      setError('Mỗi tệp chứng cứ tối đa 3 MB.')
      return
    }

    setError('')
    setUploadingIdx(idx)
    try {
      const id = await upload(
        `/api/reports/evidence?filename=${encodeURIComponent(file.name)}`,
        file,
      )
      setItems((cur) => cur.map((item, i) => (
        i === idx
          ? { ...item, evidenceFiles: [...item.evidenceFiles, { id, name: file.name }] }
          : item
      )))
    } catch (err) {
      setError(err.message || 'Không tải lên được tệp chứng cứ.')
    } finally {
      setUploadingIdx(-1)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy || uploadingIdx !== -1) return
    setError('')
    setBusy(true)
    try {
      const res = await mutate('/api/reports', {
        requestId: requestIdRef.current,
        contextType,
        contextId,
        ...(occurredAt ? { occurredAt: new Date(occurredAt).toISOString() } : {}),
        items: items.map((item) => ({
          reasonCode: item.reasonCode,
          description: item.description,
          evidenceRef: item.evidenceRef,
          evidenceIds: item.evidenceFiles.map((f) => f.id),
        })),
      })
      onSubmitted?.(res.report)
    } catch (err) {
      setError(formatApiError(err, 'Không thể gửi phản ánh.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="report-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.()
      }}
    >
      <div className="dashboard-card report-modal admin-stack">
        <div className="dashboard-card__heading">
          <div>
            <h3 id="report-modal-title">Báo cáo vi phạm{targetName ? ` · ${targetName}` : ''}</h3>
          </div>
          <button
            type="button"
            className="button button--ghost button--small"
            disabled={busy}
            onClick={onClose}
          >
            Đóng
          </button>
        </div>

        {policy.loading ? (
          <p className="muted">Đang tải danh mục lý do...</p>
        ) : policy.error ? (
          <p className="form-message form-message--error" role="alert">{policy.error}</p>
        ) : (
          <form className="admin-stack" onSubmit={submit}>
            <label className="form-field">
              <span>Thời điểm xảy ra (tùy chọn)</span>
              <input
                type="datetime-local"
                value={occurredAt}
                disabled={busy}
                onChange={(e) => setOccurredAt(e.target.value)}
              />
            </label>

            {items.map((item, idx) => {
              const selectedReason = policy.reasons.find((r) => r.code === item.reasonCode)
              return (
                <div key={idx} className="admin-impact-box admin-stack">
                  <div className="dashboard-card__heading">
                    <strong>Lý do #{idx + 1}</strong>
                    {items.length > 1 ? (
                      <button
                        type="button"
                        className="button button--ghost button--small"
                        disabled={busy}
                        onClick={() => setItems((cur) => cur.filter((_, i) => i !== idx))}
                      >
                        Xóa
                      </button>
                    ) : null}
                  </div>

                  <label className="form-field">
                    <span>Hành vi</span>
                    <select
                      required
                      value={item.reasonCode}
                      disabled={busy}
                      onChange={(e) => setItems((cur) => cur.map((row, i) => (
                        i === idx ? { ...row, reasonCode: e.target.value } : row
                      )))}
                    >
                      {policy.reasons.map((reason) => (
                        <option key={reason.code} value={reason.code}>
                          {reason.code} · {reason.groupLabel} · {reason.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Mô tả sự việc</span>
                    <textarea
                      required
                      rows={3}
                      minLength={5}
                      maxLength={1000}
                      value={item.description}
                      disabled={busy}
                      onChange={(e) => setItems((cur) => cur.map((row, i) => (
                        i === idx ? { ...row, description: e.target.value } : row
                      )))}
                      placeholder={selectedReason?.evidenceRules || 'Nêu rõ sự việc đã xảy ra...'}
                    />
                  </label>

                  <label className="form-field">
                    <span>Tệp chứng cứ (JPG, PNG, PDF ≤ 3 MB)</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      disabled={busy || uploadingIdx !== -1 || item.evidenceFiles.length >= 5}
                      onChange={(e) => handleFileChange(idx, e)}
                    />
                  </label>

                  {item.evidenceFiles.length > 0 ? (
                    <div className="report-evidence-chips">
                      {item.evidenceFiles.map((file) => (
                        <span key={file.id} className="neutral-status">
                          {file.name}
                          <button
                            type="button"
                            className="text-link"
                            aria-label={`Bỏ tệp ${file.name}`}
                            disabled={busy}
                            onClick={() => setItems((cur) => cur.map((row, i) => (
                              i === idx
                                ? { ...row, evidenceFiles: row.evidenceFiles.filter((f) => f.id !== file.id) }
                                : row
                            )))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <label className="form-field">
                    <span>Tham chiếu bổ sung (nếu chưa đính kèm tệp)</span>
                    <input
                      type="text"
                      maxLength={300}
                      value={item.evidenceRef}
                      disabled={busy}
                      onChange={(e) => setItems((cur) => cur.map((row, i) => (
                        i === idx ? { ...row, evidenceRef: e.target.value } : row
                      )))}
                      placeholder="Ví dụ: Tin nhắn lúc 19:30 ngày 18/12..."
                    />
                  </label>
                </div>
              )
            })}

            {items.length < 10 ? (
              <div>
                <button
                  type="button"
                  className="button button--outline button--small"
                  disabled={busy}
                  onClick={() => setItems((cur) => [...cur, createItem(policy.reasons[0]?.code || '')])}
                >
                  + Thêm lý do phụ
                </button>
              </div>
            ) : null}

            {error ? <p className="form-message form-message--error" role="alert">{error}</p> : null}

            <div className="account-form__actions">
              <button
                type="submit"
                className="button button--primary"
                disabled={busy || uploadingIdx !== -1}
              >
                {busy ? 'Đang gửi...' : uploadingIdx !== -1 ? 'Đang tải tệp...' : 'Gửi phản ánh'}
              </button>
              <button type="button" className="button button--outline" disabled={busy} onClick={onClose}>
                Hủy
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default ReportModal
