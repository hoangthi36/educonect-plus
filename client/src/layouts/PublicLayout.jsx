import { useAuth } from '../features/auth/AuthContext.jsx'
import { Navigate } from 'react-router-dom'
import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import SiteFooter from '../components/SiteFooter.jsx'
import SiteHeader from '../components/SiteHeader.jsx'

function PublicLayout() {
  const {user,status,refresh}=useAuth()
  const location = useLocation()

  useEffect(() => {
    if (location.hash) {
      const section = document.getElementById(location.hash.slice(1))
      if (section) {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }

    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname, location.hash])

  if(user?.role==='admin' && location.pathname!=='/admin') return <Navigate to="/admin" replace/>
  return (
    <div className="app-shell" key={user?user.id+user.role:'guest'}>
      {status==='error' && <div role="alert">Không thể kiểm tra phiên. <button onClick={refresh}>Thử lại</button></div>}
      <a className="skip-link" href="#main-content">
        Bỏ qua điều hướng
      </a>
      <SiteHeader />
      <main id="main-content">
        <Outlet />
      </main>
      {!user && <SiteFooter />}
    </div>
  )
}

export default PublicLayout
