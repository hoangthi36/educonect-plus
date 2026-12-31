import { Link } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { getFooterExploreLinks } from '../utils/navigation.js'
import Brand from './Brand.jsx'

function SiteFooter() {
  const auth = useAuth()
  const exploreLinks = getFooterExploreLinks(auth.user?.role)

  return (
    <footer className="site-footer">
      <div className="container site-footer__grid">
        <div>
          <Brand footer />
          <p className="site-footer__note">
            Nền tảng kết nối phụ huynh và gia sư cho nhu cầu học trực tiếp 1–1.
          </p>
        </div>

        <div className="site-footer__links">
          <strong>Khám phá</strong>
          {exploreLinks.map((item) => (
            <Link key={item.to} to={item.to}>{item.label}</Link>
          ))}
        </div>

        <div className="site-footer__links">
          <strong>Thông tin</strong>
          <Link to="/support">Trung tâm hỗ trợ</Link>
        </div>
      </div>
      <div className="container site-footer__bottom">
        <span>© 2026 Educonnect+</span>
      </div>
    </footer>
  )
}

export default SiteFooter
