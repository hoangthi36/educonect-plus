import { Link } from 'react-router-dom'
import { useResource } from '../features/auth/useResource.js'

export function Result({ resource, children, empty = 'Chưa có dữ liệu.' }) {
  const { data, error, status, reload } = resource
  if (error) return <div className="form-message form-message--error" role="alert">
    {status === 403 ? 'Bạn không có quyền truy cập.' : error} {' '}
    {status === 401 ? <Link to="/login">Đăng nhập lại</Link> : <button type="button" onClick={reload}>Thử lại</button>}
  </div>
  if (!data) return <p role="status">Đang tải…</p>
  if (empty && data.items?.length === 0) return <div className="empty-state" role="status">{empty}</div>
  return children(data)
}

export default function Resource({ path, ...props }) {
  return <Result resource={useResource(path)} {...props} />
}
