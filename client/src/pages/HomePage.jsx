import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Resource from '../components/Resource.jsx'
import TutorCard from '../components/TutorCard.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { subjectOptions } from '../subjects.js'
import { canBrowseTutors } from '../utils/navigation.js'

const connectionSteps = [
  {
    title: 'Tìm người phù hợp',
    description: 'Chọn môn học, khu vực và khung giờ phù hợp với gia đình.',
  },
  {
    title: 'Đồng ý trao đổi',
    description: 'Phụ huynh và gia sư thống nhất mục tiêu, cách học và mức phí dự kiến.',
  },
  {
    title: 'Xác nhận học',
    description: 'Một bên đề xuất nội dung, lịch và học phí. Bên kia xác nhận để bắt đầu học.',
  },
]

function HomePage() {
  const auth = useAuth()
  const [subject, setSubject] = useState('')
  const [location, setLocation] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const navigate = useNavigate()

  const isCheckingAuth = auth.status === 'loading'
  const isTutor = !canBrowseTutors(auth.user?.role)
  const isParent = auth.user?.role === 'parent'

  const handleSearch = (event) => {
    event.preventDefault()
    const params = new URLSearchParams()
    if (subject.trim()) params.set('subject', subject.trim())
    if (location) params.set('location', location)
    if (maxPrice) params.set('maxPrice', maxPrice)
    navigate(`/tutors${params.size ? `?${params.toString()}` : ''}`)
  }

  return (
    <>
      <section className="hero-section">
        <div className="container hero">
          <div className="hero__content">
            {isTutor ? (
              <>
                <span className="eyebrow">Không gian gia sư · Học trực tiếp 1–1</span>
                <h1>
                  Kết nối với nhu cầu học phù hợp.
                  <span>Quản lý lớp và trao đổi minh bạch.</span>
                </h1>
                <p className="hero__lead">
                  Xem bảng tin nhu cầu của phụ huynh, gửi yêu cầu trao đổi, thống nhất lịch học
                  và theo dõi số dư Token của bạn.
                </p>
                <div className="hero-tutor-actions">
                  <Link className="button button--primary" to="/posts">Xem nhu cầu học</Link>
                  <Link className="button button--outline" to="/tutor/dashboard">Không gian gia sư</Link>
                  <Link className="button button--ghost" to="/connections">Kết nối của tôi</Link>
                  <Link className="button button--ghost" to="/tutor/credits">Token &amp; giao dịch</Link>
                </div>
              </>
            ) : (
              <>
                <span className="eyebrow">Kết nối gia sư 1–1 · Học trực tiếp</span>
                <h1>
                  Gia sư phù hợp.
                  <span>Kết nối để cùng tiến bộ.</span>
                </h1>
                <p className="hero__lead">
                  Tìm gia sư dạy trực tiếp 1–1, trao đổi nhu cầu và thống nhất lịch học.
                  Phụ huynh không đặt cọc qua nền tảng.
                </p>

                <form className="hero-search" onSubmit={handleSearch} aria-label="Tìm gia sư">
                  <label className="search-field">
                    <span>Môn học</span>
                    <input
                      type="search"
                      value={subject}
                      onChange={(event) => setSubject(event.target.value)}
                      placeholder="Ví dụ: Toán lớp 9"
                    />
                  </label>
                  <label className="search-field search-field--location">
                    <span>Khu vực</span>
                    <select value={location} onChange={(event) => setLocation(event.target.value)}>
                      <option value="">Tất cả</option>
                      <option>Hà Nội</option>
                      <option>TP. Hồ Chí Minh</option>
                      <option>Đà Nẵng</option>
                    </select>
                  </label>
                  <label className="search-field search-field--fee">
                    <span>Học phí tối đa (VNĐ/buổi)</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={maxPrice}
                      onChange={(event) => setMaxPrice(event.target.value)}
                      placeholder="Ví dụ: 200000"
                    />
                  </label>
                  <button className="button button--primary hero-search__submit" type="submit">
                    Tìm gia sư
                  </button>
                </form>
                <p className="hero__search-note">Hồ sơ công khai không chứa thông tin liên hệ riêng tư.</p>
              </>
            )}
          </div>

          <div className="hero__visual" aria-label="Kết nối phụ huynh và gia sư">
            <div className="hero__glow" />
            <div className="connection-card connection-card--parent">
              <span className="connection-card__icon" aria-hidden="true">PH</span>
              <div>
                <strong>Phụ huynh</strong>
                <small>Chia sẻ nhu cầu học</small>
              </div>
            </div>
            <div className="connection-line" aria-hidden="true">
              <span />
            </div>
            <div className="connection-card connection-card--tutor">
              <span className="connection-card__icon" aria-hidden="true">GS</span>
              <div>
                <strong>{isTutor ? 'Gia sư sẵn sàng' : 'Gia sư phù hợp'}</strong>
                <small>Cùng trao đổi lịch học</small>
              </div>
            </div>
            <div className="trust-note">
              <span aria-hidden="true">✓</span>
              <p><strong>Thông tin vừa đủ</strong><small>Trao đổi trước khi đồng hành</small></p>
            </div>
          </div>
        </div>
      </section>

      <section className="trust-strip" aria-label="Nguyên tắc kết nối">
        <div className="container trust-strip__grid">
          <div><strong>Dạy trực tiếp 1–1</strong><span>Linh hoạt theo nhu cầu học</span></div>
          <div><strong>Phụ huynh không đặt cọc</strong><span>Hai bên tự thỏa thuận học phí</span></div>
          <div><strong>Kết nối minh bạch</strong><span>Thống nhất trước lịch học</span></div>
        </div>
      </section>

      {!isTutor && (
        <>
          <section className="section" aria-labelledby="subjects-title">
            <div className="container">
              <div className="section-heading section-heading--row">
                <div>
                  <span className="eyebrow">Bắt đầu từ môn học</span>
                  <h2 id="subjects-title">Bạn đang cần hỗ trợ môn nào?</h2>
                </div>
                <Link className="text-link" to="/tutors">Xem danh mục gia sư</Link>
              </div>
              <div className="subject-list">
                {subjectOptions.map((item) => (
                  <Link key={item} className="subject-chip" to={`/tutors?subject=${encodeURIComponent(item)}`}>
                    <span aria-hidden="true">✦</span>
                    {item}
                  </Link>
                ))}
              </div>
            </div>
          </section>

          <section className="section section--tint" aria-labelledby="featured-title">
            <div className="container">
              <div className="section-heading section-heading--row">
                <div>
                  <span className="eyebrow">Đã xác minh</span>
                  <h2 id="featured-title">Khám phá gia sư</h2>
                </div>
              </div>

              {isCheckingAuth ? (
                <p role="status">Đang kiểm tra phiên…</p>
              ) : (
                <Resource path="/api/tutors/featured" empty="Chưa có gia sư nổi bật. Hãy xem danh mục gia sư.">
                  {({ items: featuredTutors }) => (
                    <div className="tutor-grid">
                      {featuredTutors.map((tutor) => <TutorCard tutor={tutor} key={tutor.id} />)}
                    </div>
                  )}
                </Resource>
              )}
            </div>
          </section>
        </>
      )}

      <section className="section process-section" id="how-it-works" aria-labelledby="process-title">
        <div className="container process-grid">
          <div className="process-intro">
            <span className="eyebrow">Cách hoạt động</span>
            <h2 id="process-title">Ba bước để bắt đầu một kết nối phù hợp</h2>
            <p>
              Educonnect+ ưu tiên một hành trình dễ hiểu: bắt đầu từ nhu cầu thật, trao đổi rõ ràng
              và chỉ tiếp tục khi cả hai bên thấy phù hợp.
            </p>
            {isTutor ? (
              <Link className="button button--secondary" to="/account/profile">Hoàn thiện hồ sơ gia sư</Link>
            ) : isParent ? (
              <Link className="button button--secondary" to="/tutors">Tìm gia sư ngay</Link>
            ) : (
              <Link className="button button--secondary" to="/register">Tạo tài khoản</Link>
            )}
          </div>
          <ol className="process-list">
            {connectionSteps.map((step) => (
              <li key={step.title}>
                <span className="process-list__dot" aria-hidden="true" />
                <div><h3>{step.title}</h3><p>{step.description}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {!isTutor && (
        <section className="section audience-section" aria-labelledby="audience-title">
          <div className="container">
            <div className="section-heading section-heading--center">
              <span className="eyebrow">Mỗi bên một nhu cầu</span>
              <h2 id="audience-title">Educonnect+ đồng hành từ điểm bắt đầu</h2>
            </div>
            <div className="audience-grid">
              {isParent ? (
                <>
                  <article className="audience-card audience-card--parent">
                    <span>Phụ huynh</span>
                    <h3>Tìm người phù hợp với mục tiêu học</h3>
                    <p>Lọc theo môn học, trình độ, khu vực và mức phí dự kiến.</p>
                    <Link className="button button--light" to="/tutors">Tìm gia sư</Link>
                  </article>
                  <article className="audience-card audience-card--tutor">
                    <span>Trao đổi trực tiếp</span>
                    <h3>Theo dõi kết nối đang mở</h3>
                    <p>Trao đổi rõ mục tiêu, lịch học và học phí trước khi xác nhận học.</p>
                    <Link className="button button--primary" to="/connections">Kết nối của tôi</Link>
                  </article>
                </>
              ) : (
                <>
                  <article className="audience-card audience-card--parent">
                    <span>Phụ huynh</span>
                    <h3>Tìm người phù hợp với mục tiêu học</h3>
                    <p>Mô tả nhu cầu, xem thông tin công khai và trao đổi trước lịch học.</p>
                    <Link className="button button--light" to="/register?role=parent">Đăng ký dành cho phụ huynh</Link>
                  </article>
                  <article className="audience-card audience-card--tutor">
                    <span>Gia sư</span>
                    <h3>Chia sẻ chuyên môn đúng ngữ cảnh</h3>
                    <p>Xây dựng hồ sơ cơ bản và tiếp cận những nhu cầu phù hợp sau khi xác minh hồ sơ.</p>
                    <Link className="button button--primary" to="/register?role=tutor">Đăng ký dành cho gia sư</Link>
                  </article>
                </>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  )
}

export default HomePage
