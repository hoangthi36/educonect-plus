import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { apiRequest } from '../features/auth/api.js'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { findAdminSection, formatBadgeCount, getVisibleAdminGroups } from '../utils/adminNav.js'
import NotificationBell from '../components/NotificationBell.jsx'
import ForbiddenPage from '../pages/ForbiddenPage.jsx'

function ConsoleLayout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [badges, setBadges] = useState({})
  const toggleRef = useRef(null)

  const groups = getVisibleAdminGroups(user?.permissions)
    .map(group => ({ ...group, items: group.items.filter(item => item.key !== 'overview' || user.permissions.includes('dashboard')) }))
    .filter(group => group.items.length)
  const current = findAdminSection(location.pathname)

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (user?.role !== 'admin') return undefined
    const controller = new AbortController()
    apiRequest('/api/admin/badges', {
      signal: controller.signal,
      headers: { 'x-active-role': user.role },
    })
      .then((payload) => {
        if (!controller.signal.aborted && payload?.badges) {
          setBadges(payload.badges)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [location.pathname, user?.id, user?.role])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  const handleLogout = async () => {
    setLogoutError('')
    try {
      await logout()
      navigate('/admin/login', { replace: true })
    } catch (error) {
      setLogoutError(error.message || 'Không thể đăng xuất.')
    }
  }

  if (current.key === 'overview' && !user.permissions.includes('dashboard')) {
    const first = groups[0]?.items[0]
    return first ? <Navigate replace to={first.to} /> : <ForbiddenPage />
  }

  return (
    <div className="admin-shell">
      <a className="skip-link" href="#main-content">
        Bỏ qua điều hướng
      </a>

      <aside className={`admin-sidebar${menuOpen ? ' is-open' : ''}`} id="admin-navigation">
        <Link className="admin-brand" to="/admin" onClick={() => setMenuOpen(false)}>
          <img src="/brand/educonect-logo.png" alt="" width="36" height="36" />
          <div>
            <strong>Educonect+</strong>
            <small>Quản trị nội bộ</small>
          </div>
        </Link>

        <nav className="admin-nav" aria-label="Điều hướng quản trị">
          {groups.map((group) => (
            <div className="admin-nav__group" key={group.id}>
              <span className="admin-nav__label">{group.label}</span>
              <ul>
                {group.items.map((item) => {
                  const badgeText = formatBadgeCount(badges[item.key])
                  return (
                    <li key={item.key}>
                      <NavLink
                        to={item.to}
                        end={Boolean(item.end)}
                        className={({ isActive }) => `admin-nav__link${isActive ? ' is-active' : ''}`}
                        onClick={() => setMenuOpen(false)}
                      >
                        <span>{item.label}</span>
                        {badgeText && <span className="admin-nav__badge">{badgeText}</span>}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      {menuOpen && (
        <button
          type="button"
          className="admin-backdrop"
          aria-label="Đóng menu quản trị"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar__left">
            <button
              ref={toggleRef}
              type="button"
              className="admin-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="admin-navigation"
              aria-label={menuOpen ? 'Đóng menu quản trị' : 'Mở menu quản trị'}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span />
              <span />
              <span />
            </button>
            <div>
              <nav className="admin-breadcrumb" aria-label="Đường dẫn quản trị">
                <Link to="/admin">Quản trị</Link>
                {current.key !== 'overview' && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span>{current.label}</span>
                  </>
                )}
              </nav>
              <h1>{current.label}</h1>
            </div>
          </div>

          <div className="admin-topbar__account">
            <NotificationBell />
            <div>
              <strong>{user?.name}</strong>
              <small>Quản trị viên · {user?.email}</small>
            </div>
            <button type="button" className="button button--outline button--small" onClick={handleLogout}>
              Đăng xuất
            </button>
            {logoutError && <span className="header-auth-error" role="alert">{logoutError}</span>}
          </div>
        </header>

        <main className="admin-content" id="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default ConsoleLayout
