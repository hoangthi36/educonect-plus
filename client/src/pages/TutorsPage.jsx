import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import TutorCard from '../components/TutorCard.jsx'
import { apiRequest } from '../features/auth/api.js'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { subjectOptions } from '../subjects.js'
import { canBrowseTutors } from '../utils/navigation.js'
import {
  buildActiveFilterChips,
  levelSuggestions,
  sortOptions,
} from '../utils/tutorFormat.js'

const RADIUS_OPTIONS = [
  { value: '', label: 'Không giới hạn bán kính' },
  { value: '3', label: 'Trong 3 km' },
  { value: '5', label: 'Trong 5 km' },
  { value: '10', label: 'Trong 10 km' },
  { value: '20', label: 'Trong 20 km' },
  { value: '50', label: 'Trong 50 km' },
]

function ActiveFilterChips({ chips, onRemove }) {
  if (!chips.length) return null
  return (
    <div className="active-filters" aria-label="Bộ lọc đang áp dụng">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="filter-chip"
          onClick={() => onRemove(chip)}
          aria-label={`Bỏ bộ lọc ${chip.label}`}
        >
          <span>{chip.label}</span>
          <span aria-hidden="true">×</span>
        </button>
      ))}
    </div>
  )
}

function TutorsPage() {
  const auth = useAuth()
  const isCheckingAuth = auth.status === 'loading'
  const isTutor = !canBrowseTutors(auth.user?.role)
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [locating, setLocating] = useState(false)
  const [geoError, setGeoError] = useState('')
  const prevQueryRef = useRef(null)
  const loadMoreAbortRef = useRef(null)

  const filters = useMemo(() => ({
    q: searchParams.get('q') ?? '',
    subject: searchParams.get('subject') ?? '',
    level: searchParams.get('level') ?? '',
    location: searchParams.get('location') ?? '',
    minPrice: searchParams.get('minPrice') ?? '',
    maxPrice: searchParams.get('maxPrice') ?? '',
    sort: searchParams.get('sort') || 'relevance',
    near: searchParams.get('near') ?? '',
    lat: searchParams.get('lat') ?? '',
    lng: searchParams.get('lng') ?? '',
    radius: searchParams.get('radius') ?? '',
  }), [searchParams])

  const hasCoords = Boolean(filters.lat && filters.lng)
  const chips = useMemo(() => buildActiveFilterChips(filters), [filters])
  const hasFilters = chips.length > 0 || filters.sort !== 'relevance'

  const queryKey = useMemo(() => {
    const params = new URLSearchParams()
    for (const key of ['q', 'subject', 'level', 'location', 'minPrice', 'maxPrice']) {
      if (filters[key]) params.set(key, filters[key])
    }
    if (filters.sort && filters.sort !== 'relevance') params.set('sort', filters.sort)
    if (hasCoords) {
      params.set('lat', filters.lat)
      params.set('lng', filters.lng)
      if (filters.near === 'true' || filters.near === '1') params.set('near', 'true')
      if (filters.radius) params.set('radius', filters.radius)
    }
    return params.toString()
  }, [filters, hasCoords])

  const [state, setState] = useState({
    items: [],
    total: 0,
    nextCursor: null,
    loading: true,
    error: '',
    loadingMore: false,
    loadMoreError: '',
  })

  useEffect(() => {
    if (isCheckingAuth || isTutor) return undefined

    const controller = new AbortController()
    const delay = prevQueryRef.current === null ? 0 : 200

    setState({
      items: [],
      total: 0,
      nextCursor: null,
      loading: true,
      error: '',
      loadingMore: false,
      loadMoreError: '',
    })

    const timer = setTimeout(async () => {
      prevQueryRef.current = queryKey
      try {
        const path = queryKey ? `/api/tutors?${queryKey}` : '/api/tutors'
        const payload = await apiRequest(path, { signal: controller.signal })
        if (controller.signal.aborted) return
        setState({
          items: payload.items ?? [],
          total: payload.total ?? 0,
          nextCursor: payload.nextCursor ?? null,
          loading: false,
          error: '',
          loadingMore: false,
          loadMoreError: '',
        })
      } catch (error) {
        if (controller.signal.aborted) return
        const fieldText = error.fields ? Object.values(error.fields).join(' ') : ''
        setState({
          items: [],
          total: 0,
          nextCursor: null,
          loading: false,
          error: fieldText || error.message || 'Không thể tải danh sách gia sư.',
          loadingMore: false,
          loadMoreError: '',
        })
      }
    }, delay)

    return () => {
      clearTimeout(timer)
      controller.abort()
      loadMoreAbortRef.current?.abort()
    }
  }, [queryKey, reloadCount, isCheckingAuth, isTutor])

  const updateParams = (patch) => {
    const nextParams = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value) nextParams.set(key, String(value))
      else nextParams.delete(key)
    }
    if ((!nextParams.get('lat') || !nextParams.get('lng')) && nextParams.get('sort') === 'distance') {
      nextParams.delete('sort')
    }
    setSearchParams(nextParams, { replace: true })
  }

  const removeChip = (chip) => {
    const patch = {}
    for (const key of chip.removeKeys) patch[key] = ''
    updateParams(patch)
  }

  const resetFilters = () => {
    setGeoError('')
    setSearchParams({}, { replace: true })
  }

  const requestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Trình duyệt của bạn không hỗ trợ lấy vị trí hiện tại.')
      return
    }
    setLocating(true)
    setGeoError('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        updateParams({
          lat: position.coords.latitude.toFixed(4),
          lng: position.coords.longitude.toFixed(4),
          near: 'true',
        })
      },
      () => {
        setLocating(false)
        setGeoError('Không lấy được vị trí. Bạn vẫn có thể lọc theo khu vực và môn học.')
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )
  }

  const clearLocation = () => {
    setGeoError('')
    updateParams({ lat: '', lng: '', near: '', radius: '' })
  }

  const loadMore = async () => {
    if (!state.nextCursor || state.loadingMore) return
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    loadMoreAbortRef.current = controller

    setState((current) => ({ ...current, loadingMore: true, loadMoreError: '' }))
    try {
      const separator = queryKey ? '&' : ''
      const path = `/api/tutors?${queryKey}${separator}cursor=${encodeURIComponent(state.nextCursor)}`
      const payload = await apiRequest(path, { signal: controller.signal })
      if (controller.signal.aborted) return

      setState((current) => {
        const seen = new Set(current.items.map((item) => item.id))
        const appended = (payload.items ?? []).filter((item) => !seen.has(item.id))
        return {
          ...current,
          items: [...current.items, ...appended],
          total: payload.total ?? current.total,
          nextCursor: payload.nextCursor ?? null,
          loadingMore: false,
          loadMoreError: '',
        }
      })
    } catch (error) {
      if (controller.signal.aborted) return
      setState((current) => ({
        ...current,
        loadingMore: false,
        loadMoreError: error.message || 'Không thể tải thêm gia sư.',
      }))
    }
  }

  if (isCheckingAuth) {
    return (
      <section className="directory-page">
        <div className="container">
          <p role="status">Đang kiểm tra phiên…</p>
        </div>
      </section>
    )
  }

  if (isTutor) {
    return <Navigate to="/posts" replace />
  }

  return (
    <section className="directory-page">
      <div className="container directory-page__intro">
        <div>
          <span className="eyebrow">Danh mục công khai</span>
          <h1>Tìm gia sư phù hợp với nhu cầu của bạn</h1>
          <p>Lọc hồ sơ đã xác minh theo tên, môn học, trình độ, khu vực, mức phí và khoảng cách.</p>
        </div>
      </div>

      <div className="container">
        <div className="directory-layout">
          <aside className="filter-panel" aria-label="Bộ lọc gia sư">
            <div className="filter-panel__heading">
              <div><span aria-hidden="true">⌕</span><strong>Bộ lọc tìm kiếm</strong></div>
              {hasFilters && (
                <button className="filter-reset-link" type="button" onClick={resetFilters}>
                  Đặt lại
                </button>
              )}
            </div>

            <label className="form-field">
              <span>Tên gia sư hoặc từ khóa</span>
              <input
                type="search"
                value={filters.q}
                maxLength={120}
                onChange={(event) => updateParams({ q: event.target.value })}
                placeholder="Ví dụ: Thầy Minh, IELTS"
              />
            </label>

            <label className="form-field">
              <span>Môn học</span>
              <input
                list="subject-suggestions"
                type="search"
                value={filters.subject}
                maxLength={100}
                onChange={(event) => updateParams({ subject: event.target.value })}
                placeholder="Ví dụ: Toán, Tiếng Anh"
              />
              <datalist id="subject-suggestions">
                {subjectOptions.map((subject) => <option key={subject} value={subject} />)}
              </datalist>
            </label>

            <label className="form-field">
              <span>Lớp hoặc trình độ</span>
              <input
                list="level-suggestions"
                type="search"
                value={filters.level}
                maxLength={100}
                onChange={(event) => updateParams({ level: event.target.value })}
                placeholder="Ví dụ: Lớp 9, IELTS"
              />
              <datalist id="level-suggestions">
                {levelSuggestions.map((item) => <option key={item} value={item} />)}
              </datalist>
            </label>

            <label className="form-field">
              <span>Khu vực</span>
              <input
                type="search"
                value={filters.location}
                maxLength={100}
                onChange={(event) => updateParams({ location: event.target.value })}
                placeholder="Ví dụ: Hà Nội, Cầu Giấy"
              />
            </label>

            <div className="filter-price-row">
              <label className="form-field">
                <span>Học phí từ (VNĐ)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="10000"
                  value={filters.minPrice}
                  onChange={(event) => updateParams({ minPrice: event.target.value })}
                  placeholder="150000"
                />
              </label>
              <label className="form-field">
                <span>Đến tối đa (VNĐ)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="10000"
                  value={filters.maxPrice}
                  onChange={(event) => updateParams({ maxPrice: event.target.value })}
                  placeholder="250000"
                />
              </label>
            </div>

            <div className="filter-location">
              <span className="filter-location__label">Khoảng cách (tùy chọn)</span>
              <div className="filter-location__actions">
                <button
                  className="button button--outline button--small"
                  type="button"
                  disabled={locating}
                  onClick={requestLocation}
                >
                  {locating ? 'Đang lấy vị trí…' : hasCoords ? 'Cập nhật vị trí' : 'Dùng vị trí hiện tại'}
                </button>
                {hasCoords && (
                  <button className="filter-reset-link" type="button" onClick={clearLocation}>
                    Xóa vị trí
                  </button>
                )}
              </div>

              {geoError && <p className="filter-error" role="alert">{geoError}</p>}

              {hasCoords ? (
                <>
                  <label className="filter-checkbox">
                    <input
                      type="checkbox"
                      checked={filters.near === 'true' || filters.near === '1'}
                      onChange={(event) => updateParams({ near: event.target.checked ? 'true' : '' })}
                    />
                    <span>Ưu tiên gia sư gần</span>
                  </label>
                  <label className="form-field">
                    <span>Bán kính</span>
                    <select
                      value={filters.radius}
                      onChange={(event) => updateParams({ radius: event.target.value })}
                    >
                      {RADIUS_OPTIONS.map((opt) => (
                        <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <small className="filter-hint">Không cần GPS vẫn lọc được theo khu vực ở trên.</small>
              )}
            </div>

            <button className="button button--outline filter-reset-button" type="button" onClick={resetFilters}>
              Xóa toàn bộ bộ lọc
            </button>
          </aside>

          <div className="directory-results">
            <div className="directory-results__heading">
              <div>
                <span className="eyebrow">Kết quả</span>
                <h2 aria-live="polite">
                  {state.loading ? 'Đang tìm gia sư…' : `${state.total} hồ sơ phù hợp`}
                </h2>
              </div>
              <label className="directory-results__controls">
                <span>Sắp xếp</span>
                <select
                  className="sort-select"
                  value={filters.sort}
                  onChange={(event) => updateParams({ sort: event.target.value === 'relevance' ? '' : event.target.value })}
                >
                  {sortOptions.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      disabled={option.value === 'distance' && !hasCoords}
                    >
                      {option.label}{option.value === 'distance' && !hasCoords ? ' (cần vị trí)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <details className="ranking-info">
              <summary>Cách sắp xếp</summary>
              <p>
                Mặc định kết hợp độ phù hợp với điểm ưu tiên từ đánh giá phụ huynh, số học sinh từng học và hoạt động gần đây.
                Lịch sử mua Token đóng góp tối đa 2/100 điểm ưu tiên (tối đa 0,6 điểm trong tìm kiếm).
                Khi bật &ldquo;Ưu tiên gia sư gần&rdquo;, kết quả tính 70% khoảng cách và 30% điểm ưu tiên;
                hồ sơ chưa có tọa độ được xếp ở cuối.
              </p>
            </details>

            <ActiveFilterChips chips={chips} onRemove={removeChip} />

            {state.error ? (
              <div className="form-message form-message--error" role="alert">
                <span>{state.error}</span>{' '}
                <button
                  className="button button--outline button--small"
                  type="button"
                  onClick={() => setReloadCount((count) => count + 1)}
                >
                  Thử lại
                </button>
              </div>
            ) : state.loading ? (
              <p role="status">Đang tải danh sách gia sư…</p>
            ) : state.items.length > 0 ? (
              <>
                <div className="directory-results__list">
                  {state.items.map((tutor) => <TutorCard key={tutor.id} tutor={tutor} layout="list" />)}
                </div>

                {state.loadMoreError && (
                  <div className="form-message form-message--error" role="alert">
                    <span>{state.loadMoreError}</span>{' '}
                    <button className="button button--outline button--small" type="button" onClick={loadMore}>
                      Thử lại
                    </button>
                  </div>
                )}

                {state.nextCursor && (
                  <div className="directory-results__more">
                    <button
                      className="button button--outline"
                      type="button"
                      disabled={state.loadingMore}
                      onClick={loadMore}
                    >
                      {state.loadingMore ? 'Đang tải thêm…' : `Xem thêm (${state.items.length}/${state.total})`}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="empty-state" role="status">
                <span className="empty-state__icon" aria-hidden="true">⌕</span>
                <h2>Chưa có hồ sơ phù hợp</h2>
                <p>Hãy bỏ bớt từng điều kiện hoặc mở rộng khu vực và mức học phí dự kiến.</p>
                <ActiveFilterChips chips={chips} onRemove={removeChip} />
                <button className="button button--primary" type="button" onClick={resetFilters}>
                  Đặt lại tất cả bộ lọc
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

export default TutorsPage
