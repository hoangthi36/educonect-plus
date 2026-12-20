import { NavLink, Outlet } from 'react-router-dom'
import { dashboardPathForRole, roleLabels, useAuth } from '../features/auth/AuthContext.jsx'

export default function ClientLayout(){
  const {user}=useAuth()
  const tutor=user.role==='tutor'
  return <div className="container workspace" key={user.id+user.role}>
    <aside className="dashboard-card workspace-nav">
      <strong>{roleLabels[user.role]}</strong>
      <NavLink to={dashboardPathForRole(user.role)}>Tổng quan</NavLink>
      <NavLink to="/account/profile">Hồ sơ của tôi</NavLink>
      {!user.tutorLocked && <><NavLink to="/posts?mine=1">{tutor?'Bài giới thiệu':'Nhu cầu của tôi'}</NavLink>
      <NavLink to="/connections">Kết nối và tin nhắn</NavLink></>}
      {tutor && <NavLink to="/tutor/credits">Giao dịch của tôi</NavLink>}
      <NavLink to="/support">Hỗ trợ</NavLink>
    </aside>
    <div><Outlet/></div>
  </div>
}
