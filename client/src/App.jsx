import { Route, Routes } from 'react-router-dom'
import { RequireAuth } from './features/auth/RequireAuth.jsx'
import AdminLayout from './layouts/AdminLayout.jsx'
import PublicLayout from './layouts/PublicLayout.jsx'
import AccountProfilePage from './pages/AccountProfilePage.jsx'
import AdminLoginPage from './pages/admin/AdminLoginPage.jsx'
import AdminOverviewPage from './pages/admin/AdminOverviewPage.jsx'
import AdminSectionPage from './pages/admin/AdminSectionPage.jsx'
import ConnectionsPage from './pages/ConnectionsPage.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import PostsPage from './pages/PostsPage.jsx'
import RealDashboardPage from './pages/RealDashboardPage.jsx'
import RecoveryPage from './pages/RecoveryPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import StatusPage from './pages/StatusPage.jsx'
import TutorCreditsPage from './pages/TutorCreditsPage.jsx'
import TutorProfilePage from './pages/TutorProfilePage.jsx'
import TutorsPage from './pages/TutorsPage.jsx'
import './styles/admin.css'
import './styles/connections.css'

const pendingPages = {
  support: {
    eyebrow: 'Đang xây dựng',
    title: 'Trung tâm hỗ trợ đang được chuẩn bị',
    description:
      'Các chính sách chưa chốt sẽ không được hiển thị như cam kết. Nội dung hỗ trợ sẽ được cập nhật ở mốc phù hợp.',
  },
}

function App() {
  return (
    <Routes>
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route
        path="/admin"
        element={(
          <RequireAuth roles={['admin']} loginPath="/admin/login">
            <AdminLayout />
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
        <Route path="report-policies" element={<AdminSectionPage section="report-policies" />} />
        <Route path="support" element={<AdminSectionPage section="support" />} />
        <Route path="audit" element={<AdminSectionPage section="audit" />} />
        <Route path="*" element={<AdminSectionPage section="not-found" />} />
      </Route>

      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="tutors" element={<TutorsPage />} />
        <Route path="tutors/:tutorId" element={<TutorProfilePage />} />
        <Route path="posts" element={<PostsPage />} />
        <Route path="recovery" element={<RecoveryPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="support" element={<StatusPage {...pendingPages.support} />} />
        <Route path="connections" element={<RequireAuth roles={['parent', 'tutor']}><ConnectionsPage /></RequireAuth>} />
        <Route path="account/profile" element={<RequireAuth><AccountProfilePage /></RequireAuth>} />
        <Route path="parent/dashboard" element={<RequireAuth roles={['parent']}><RealDashboardPage role="parent" /></RequireAuth>} />
        <Route path="tutor/dashboard" element={<RequireAuth roles={['tutor']}><RealDashboardPage role="tutor" /></RequireAuth>} />
        <Route path="tutor/credits" element={<RequireAuth roles={['tutor']}><TutorCreditsPage /></RequireAuth>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default App
