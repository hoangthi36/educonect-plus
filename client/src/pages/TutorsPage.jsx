import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import TutorCard from '../components/TutorCard.jsx'
import Drawer from '../components/Drawer.jsx'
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
  const [filterOpen, setFilterOpen] = useState(false)
  const [reloadCount, setReloadCount] = useState(0)
  const [locating, setLocating] = useState(false)
  const [geoError, setGeoError] = useState('')
  const prevQueryRef = useRef(null)
  const loadMoreAbortRef = useRef(null)

  const filters = useMemo(() => ({
    q: searchParams.get('q') ?? searchParams.get('name') ?? '',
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

  const field = (key, title, placeholder, list) => <label className="form-field" key={key}><span>{title}</span><input type="search" value={filters[key]} list={list} maxLength={120} placeholder={placeholder} onChange={event => updateParams({ [key]: event.target.value })} /></label>
  const price = <div className="filter-price-row">{['minPrice', 'maxPrice'].map((key, index) => <label className="form-field" key={key}><span>{index ? "Đến (đ/buổi)" : "Từ (đ/buổi)"}</span><input type="number" inputMode="numeric" min="1" step="10000" value={filters[key]} onChange={event => updateParams({ [key]: event.target.value })} placeholder={index ? "Tối đa" : "Tối thiểu"} /></label>)}</div>
  const basics = <>{field('subject', "Môn", "Chọn môn", 'subject-suggestions')}{field('level', "Lớp", "Lớp hoặc trình độ", 'level-suggestions')}{field('location', "Khu vực", "Tỉnh, quận/huyện")}{price}</>
  return <section className="directory-page"><div className="container directory-page__intro"><h1>Tìm gia sư</h1></div><div className="container">
    <datalist id="subject-suggestions">{subjectOptions.map(item => <option key={item} value={item} />)}</datalist><datalist id="level-suggestions">{levelSuggestions.map(item => <option key={item} value={item} />)}</datalist>
    <button className="button button--outline mobile-filter-button" onClick={() => setFilterOpen(true)}>Bộ lọc{chips.length ? ' (' + chips.length + ')' : ''}</button>
    <div className="directory-layout"><div className="filter-panel" aria-label="Bộ lọc gia sư">{basics}<button className="button button--outline" onClick={() => setFilterOpen(true)}>Bộ lọc khác</button></div>
      <div className="directory-results"><div className="directory-results__heading"><h2 aria-live="polite">{state.loading ? "Đang tìm gia sư…" : state.total + " gia sư"}</h2>{hasFilters && <button className="text-link" onClick={resetFilters}>Xóa bộ lọc</button>}</div>
        <ActiveFilterChips chips={chips} onRemove={removeChip} />
        {state.error ? <div className="form-message form-message--error" role="alert">{state.error} <button className="button button--outline" onClick={() => setReloadCount(count => count + 1)}>Thử lại</button></div>
          : state.loading ? <p role="status">Đang tải gia sư…</p> : !state.items.length ? <div className="empty-state" role="status"><p>Không có gia sư phù hợp.</p><button className="button button--primary" onClick={resetFilters}>Xóa bộ lọc</button></div>
          : <><div className="directory-results__list">{state.items.map(tutor => <TutorCard key={tutor.id} tutor={tutor} layout="list" />)}</div>{state.nextCursor && <div className="directory-results__more"><button className="button button--outline" disabled={state.loadingMore} onClick={loadMore}>{state.loadingMore ? "Đang tải…" : "Xem thêm"}</button></div>}</>}
        {state.loadMoreError && <p role="alert">{state.loadMoreError} <button onClick={loadMore}>Thử lại</button></p>}
      </div>
    </div>
    {filterOpen && <Drawer title="Bộ lọc gia sư" onClose={() => setFilterOpen(false)} footer={<div className="admin-actions-row"><button className="button button--outline" onClick={resetFilters}>Xóa bộ lọc</button><button className="button button--primary" onClick={() => setFilterOpen(false)}>Xem kết quả</button></div>}><div className="filter-more-fields">
      {basics}{field('q', "Tên hoặc từ khóa", "Tìm gia sư")}
      <label className="form-field"><span>Sắp xếp</span><select value={filters.sort} onChange={event => updateParams({ sort: event.target.value === 'relevance' ? '' : event.target.value })}>{sortOptions.map(option => <option key={option.value} value={option.value} disabled={option.value === 'distance' && !hasCoords}>{option.label}</option>)}</select></label>
      <div className="admin-actions-row"><button className="button button--outline" disabled={locating} onClick={requestLocation}>{locating ? "Đang lấy vị trí…" : "Dùng vị trí hiện tại"}</button>{hasCoords && <button className="text-link" onClick={clearLocation}>Xóa vị trí</button>}</div>
      {geoError && <p role="alert" className="field-error">{geoError}</p>}{hasCoords && <><label><input type="checkbox" checked={['true', '1'].includes(filters.near)} onChange={event => updateParams({ near: event.target.checked ? 'true' : '' })} /> Ưu tiên gia sư gần</label><label className="form-field"><span>Khoảng cách</span><select value={filters.radius} onChange={event => updateParams({ radius: event.target.value })}>{RADIUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label></>}
    </div></Drawer>}
  </div></section>
}
export default TutorsPage
