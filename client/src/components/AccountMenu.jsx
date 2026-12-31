import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dashboardPathForRole, useAuth } from '../features/auth/AuthContext.jsx'
import ActionMenu from './ActionMenu.jsx'

export default function AccountMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  if (!user) return null
  return <><ActionMenu label="Menu tài khoản" trigger={<><span className="user-avatar" aria-hidden="true">{user.name?.trim().split(/\s+/).map(part => part[0]).slice(-2).join('')}</span><span className="account-menu-name">{user.name}</span><span aria-hidden="true">⌄</span></>} actions={[
    { label: user.email, disabled: true },
    { label: user.role === 'admin' ? 'Tổng quan' : 'Hồ sơ của tôi', onClick: () => navigate(user.role === 'admin' ? dashboardPathForRole('admin') : '/account/profile') },
    { label: 'Hỗ trợ', visible: user.role !== 'admin', onClick: () => navigate('/support') },
    { label: 'Chính sách', visible: user.role === 'admin' && user.permissions?.includes('policies'), onClick: () => navigate('/admin/report-policies') },
    { label: 'Đăng xuất', divider: true, onClick: async () => { try { await logout(); if (user.role === 'admin') navigate('/admin/login', { replace: true }) } catch (issue) { setError(issue.message) } } },
  ]} />{error && <span className="field-error" role="alert">{error}</span>}</>
}
