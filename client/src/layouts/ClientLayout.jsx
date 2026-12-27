import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { dashboardPathForRole, roleLabels, useAuth } from '../features/auth/AuthContext.jsx'
import '../styles/onboarding.css'

export default function ClientLayout(){
  const {user}=useAuth()
  const {pathname}=useLocation()
  if(pathname==='/connections') return <div className="connection-workspace" key={user.id+user.role}><Outlet/></div>
  const tutor=user.role==='tutor'
  return <div className="container workspace" key={user.id+user.role}>
    <aside className="dashboard-card workspace-nav">
      <strong>{roleLabels[user.role]}</strong>
      <NavLink to={dashboardPathForRole(user.role)}>Tổng quan</NavLink>
      <NavLink to="/account/profile">Hồ sơ của tôi</NavLink>
      {!user.tutorLocked && <><NavLink to="/posts/mine">Bài của tôi</NavLink>
      <NavLink to="/connections">Kết nối và tin nhắn</NavLink></>}
      {tutor && <NavLink to="/tutor/credits">Giao dịch của tôi</NavLink>}
      <NavLink to="/support">Hỗ trợ</NavLink>
    </aside>
    <div><Outlet/></div>
  </div>
}
