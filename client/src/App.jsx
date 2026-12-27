import { lazy, Suspense } from 'react'
import AdminLoginPage from './pages/admin/AdminLoginPage.jsx'
import './styles/admin.css'
import { LiveProvider } from './features/Live.jsx'
import ClientLayout from './layouts/ClientLayout.jsx'
import { useAuth } from './features/auth/AuthContext.jsx'
import './styles/workspace.css'
import './styles/uc10.css'
import RecoveryPage from './pages/RecoveryPage.jsx'
import './styles/connections.css'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { RequireAuth } from './features/auth/RequireAuth.jsx'
import PublicLayout from './layouts/PublicLayout.jsx'
import AccountProfilePage from './pages/AccountProfilePage.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import RealDashboardPage from './pages/RealDashboardPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import SupportPage from './pages/SupportPage.jsx'
import TutorProfilePage from './pages/TutorProfilePage.jsx'
import TutorCreditsPage from './pages/TutorCreditsPage.jsx'
import TutorsPage from './pages/TutorsPage.jsx'

const PostFeedPage = lazy(() => import('./pages/PostFeedPage.jsx'))
const ConsoleLayout = lazy(() => import('./layouts/ConsoleLayout.jsx'))
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage.jsx'))
const AdminSectionPage = lazy(() => import('./pages/admin/AdminSectionPage.jsx'))
const ConnectionsPage = lazy(() => import('./pages/ConnectionsPage.jsx'))

function PostFeedRedirect() {
  const { search, hash } = useLocation()
  return <Navigate replace to={'/posts' + search + hash} />
}

function AdminRedirect({ to }) {
  const { pathname, search, hash } = useLocation()
  const [target, defaults = ''] = (to ?? pathname.replace(/^\/admin\/console(?=\/|$)/, '/admin')).split('?')
  const params = new URLSearchParams(search)
  for (const [key, value] of new URLSearchParams(defaults)) params.set(key, value)
  return <Navigate replace to={{ pathname: target, search: params.toString(), hash }} />
}

function App() {
  const {user,status}=useAuth()
  const tutor=user?.role==="tutor"
  const landing=tutor?"/posts":user?.role==="admin"?"/admin":"/tutors"
  if(status==="loading") return <p role="status">Đang kiểm tra phiên…</p>
  return (
      <LiveProvider key={user?user.id+user.role+(user.tutorLocked?'-locked':''):"guest"}>
      <Suspense fallback={<p role="status">Đang tải trang…</p>}><Routes>
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route path="/admin/console/*" element={<AdminRedirect />} />
      <Route path="/admin/payments" element={<AdminRedirect to="/admin/tokens" />} />
      <Route path="/admin/ledger" element={<AdminRedirect to="/admin/tokens?tab=ledger" />} />
      <Route
        path="/admin"
        element={(
          <RequireAuth roles={['admin']} loginPath="/admin/login">
            <ConsoleLayout />
          </RequireAuth>
        )}
      >
        <Route index element={<AdminOverviewPage />} />
        <Route path="parents" element={<AdminSectionPage section="parents" />} />
        <Route path="tutors" element={<AdminSectionPage section="tutors" />} />
        <Route path="verifications" element={<AdminSectionPage section="verifications" />} />
        <Route path="posts" element={<AdminSectionPage section="posts" />} />
        <Route path="connections" element={<AdminSectionPage section="connections" />} />
        <Route path="tokens" element={<AdminSectionPage section="tokens" />} />
        <Route path="refunds" element={<AdminSectionPage section="refunds" />} />
        <Route path="cases" element={<AdminSectionPage section="cases" />} />
        <Route path="cases/:id" element={<AdminSectionPage section="cases" />} />
        <Route path="report-policies" element={<AdminSectionPage section="report-policies" />} />
        <Route path="support" element={<AdminSectionPage section="support" />} />
        <Route path="audit" element={<AdminSectionPage section="audit" />} />
        <Route path="*" element={<AdminSectionPage section="not-found" />} />
      </Route>
        <Route element={<PublicLayout />}>
          <Route index element={user?<Navigate replace to={landing}/>:<HomePage />} />
          <Route path="tutors" element={tutor?<Navigate replace to="/posts"/>:<TutorsPage />} />
          <Route path="tutors/:tutorId" element={<TutorProfilePage />} />
          <Route path="posts/feed" element={<PostFeedRedirect />} />
          <Route path="posts" element={<PostFeedPage />} />
          <Route path="posts/new" element={<RequireAuth roles={['parent','tutor']}><PostFeedPage /></RequireAuth>} />
          <Route path="posts/mine" element={<RequireAuth roles={['parent','tutor']}><PostFeedPage /></RequireAuth>} />
          <Route path="posts/:id/edit" element={<RequireAuth roles={['parent','tutor']}><PostFeedPage /></RequireAuth>} />
          <Route path="posts/:id" element={<PostFeedPage />} />
          <Route path="recovery" element={<RecoveryPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="support" element={<SupportPage />} />
          <Route element={<RequireAuth roles={['parent','tutor']}><ClientLayout/></RequireAuth>}>
          <Route path="connections" element={user?.tutorLocked?<Navigate replace to="/tutor/dashboard"/>:<ConnectionsPage />} />
          <Route path="account/profile" element={<AccountProfilePage />} />
          <Route path="parent/dashboard" element={<RequireAuth roles={['parent']}><RealDashboardPage role="parent" /></RequireAuth>} />
          <Route path="tutor/dashboard" element={<RequireAuth roles={['tutor']}><RealDashboardPage role="tutor" /></RequireAuth>} />
          <Route path="tutor/credits" element={<RequireAuth roles={['tutor']}><TutorCreditsPage /></RequireAuth>} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes></Suspense></LiveProvider>
  )
}

export default App
