import AdminLayout from './layouts/AdminLayout.jsx'
import { LiveProvider } from './features/Live.jsx'
import ClientLayout from './layouts/ClientLayout.jsx'
import { useAuth } from './features/auth/AuthContext.jsx'
import { Navigate } from 'react-router-dom'
import './styles/workspace.css'
import RecoveryPage from './pages/RecoveryPage.jsx'
import ConnectionsPage from './pages/ConnectionsPage.jsx'
import './styles/connections.css'
import { Route, Routes } from 'react-router-dom'
import { RequireAuth } from './features/auth/RequireAuth.jsx'
import PublicLayout from './layouts/PublicLayout.jsx'
import AccountProfilePage from './pages/AccountProfilePage.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import PostsPage from './pages/PostsPage.jsx'
import RealDashboardPage from './pages/RealDashboardPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import SupportPage from './pages/SupportPage.jsx'
import TutorProfilePage from './pages/TutorProfilePage.jsx'
import TutorCreditsPage from './pages/TutorCreditsPage.jsx'
import TutorsPage from './pages/TutorsPage.jsx'

function App() {
  const {user,status}=useAuth()
  const tutor=user?.role==="tutor"
  const landing=tutor?"/posts":user?.role==="admin"?"/admin":"/tutors"
  if(status==="loading") return <p role="status">Đang kiểm tra phiên…</p>
  return (
      <LiveProvider key={user?user.id+user.role+(user.tutorLocked?'-locked':''):"guest"}><Routes>
        <Route path="/admin/login" element={<LoginPage admin/>}/>
        <Route path="/admin/:area?" element={<RequireAuth roles={['admin']}><AdminLayout/></RequireAuth>}/>
        <Route element={<PublicLayout />}>
          <Route index element={user?<Navigate replace to={landing}/>:<HomePage />} />
          <Route path="tutors" element={tutor?<Navigate replace to="/posts"/>:<TutorsPage />} />
          <Route path="tutors/:tutorId" element={<TutorProfilePage />} />
          <Route path="posts" element={<PostsPage />} />
          <Route path="recovery" element={<RecoveryPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="support" element={<SupportPage />} />
          <Route element={<RequireAuth roles={['parent','tutor']}><ClientLayout/></RequireAuth>}>
          <Route path="connections" element={<RequireAuth roles={['parent', 'tutor']}>{user?.tutorLocked?<Navigate replace to="/tutor/dashboard"/>:<ConnectionsPage />}</RequireAuth>} />
          <Route path="account/profile" element={<RequireAuth><AccountProfilePage /></RequireAuth>} />
          <Route path="parent/dashboard" element={<RequireAuth roles={['parent']}><RealDashboardPage role="parent" /></RequireAuth>} />
          <Route path="tutor/dashboard" element={<RequireAuth roles={['tutor']}><RealDashboardPage role="tutor" /></RequireAuth>} />
          <Route path="tutor/credits" element={<RequireAuth roles={['tutor']}><TutorCreditsPage /></RequireAuth>} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes></LiveProvider>
  )
}

export default App
