import { subjectOptions } from '../subjects.js'
import Resource from '../components/Resource.jsx'
import { useSearchParams } from 'react-router-dom'
import TutorCard from '../components/TutorCard.jsx'

function TutorsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = {
    name: searchParams.get("name") ?? "", level: searchParams.get("level") ?? "",
    subject: searchParams.get('subject') ?? '',
    location: searchParams.get('location') ?? '',
    maxPrice: searchParams.get('maxPrice') ?? '',
  }
  const hasFilters = Object.values(filters).some(Boolean)

  const updateFilter = (key, value) => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('page')
    if (value) nextParams.set(key, value)
    else nextParams.delete(key)
    setSearchParams(nextParams, { replace: true })
  }

  const resetFilters = () => setSearchParams({}, { replace: true })

  return (
    <section className="directory-page">
      <div className="container directory-page__intro">
        <div>
          <span className="eyebrow">Danh mục công khai</span>
          <h1>Tìm gia sư phù hợp với nhu cầu của bạn</h1>
          <p>Lọc hồ sơ theo môn học, khu vực và mức phí dự kiến.</p>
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
              <span>Tên gia sư</span><input value={filters.name} onChange={e=>updateFilter("name",e.target.value)} /></label>
            <label className="form-field">Lớp hoặc trình độ<input value={filters.level} onChange={e=>updateFilter("level",e.target.value)} /></label>
            <label className="form-field">
              <span>Môn học hoặc từ khóa</span>
              <input
                list="subject-suggestions"
                type="search"
                value={filters.subject}
                onChange={(event) => updateFilter('subject', event.target.value)}
                placeholder="Ví dụ: Toán, IELTS"
              />
              <datalist id="subject-suggestions">
                {subjectOptions.map((subject) => <option key={subject} value={subject} />)}
              </datalist>
            </label>

            <label className="form-field">
              <span>Khu vực</span>
              <input value={filters.location} onChange={event => updateFilter("location", event.target.value)} />
            </label>

            <label className="form-field">
              <span>Học phí tối đa (VNĐ/buổi)</span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                value={filters.maxPrice}
                onChange={(event) => updateFilter('maxPrice', event.target.value)}
                placeholder="Ví dụ: 200000"
              />
              <small>Để trống nếu không muốn giới hạn mức phí.</small>
            </label>

            <label className="form-field">Sắp xếp<select value={searchParams.get("sort") || ""} onChange={e=>updateFilter("sort",e.target.value)}>
              <option value="">Ưu tiên khi có điểm</option><option value="fee">Phí thấp trước</option></select></label>
            <button className="button button--outline filter-reset-button" type="button" onClick={resetFilters}>
              Xóa toàn bộ bộ lọc
            </button>
          </aside>

          <Resource path={"/api/tutors?" + searchParams} empty={null}>{({ items: results,total,page }) => <div className="directory-results">
            <div className="directory-results__heading">
              <div>
                <span className="eyebrow">Kết quả</span>
                <h2 aria-live="polite">{total} hồ sơ phù hợp</h2>
              </div>
              <span>Mức phí chỉ để tham khảo</span>
            </div>

            {results.length > 0 ? (
              <div className="directory-results__list">
                {results.map((tutor) => <TutorCard key={tutor.id} tutor={tutor} layout="list" />)}
              </div>
            ) : (
              <div className="empty-state" role="status">
                <span className="empty-state__icon" aria-hidden="true">⌕</span>
                <h2>Chưa có hồ sơ phù hợp</h2>
                <p>Hãy thử mở rộng khu vực, tăng mức phí dự kiến hoặc xóa từ khóa môn học.</p>
                <button className="button button--primary" type="button" onClick={resetFilters}>
                  Đặt lại bộ lọc
                </button>
              </div>
            )}
            {page>1 && <button onClick={()=>updateFilter("page",page-1)}>Trang trước</button>}
            {page*20<total && <button onClick={()=>updateFilter("page",page+1)}>Trang sau</button>}
          </div>}</Resource>
        </div>
      </div>
    </section>
  )
}

export default TutorsPage
