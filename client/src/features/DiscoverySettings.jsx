import { useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

const path = '/api/me/discovery'

export default function DiscoverySettings() {
  const { mutate, upload } = useAuth()
  const { data, error, reload } = useResource(path)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  async function save(task) {
    setBusy(true)
    setNote('')
    try {
      await task()
      setNote('Đã cập nhật thông tin hiển thị.')
      reload()
    } catch (err) {
      setNote(err.message)
    } finally {
      setBusy(false)
    }
  }
  async function locate() {
    if (!navigator.geolocation) throw new Error('Trình duyệt không hỗ trợ vị trí.')
    const { coords } = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve,
      () => reject(new Error('Không lấy được vị trí. Bạn vẫn có thể dùng hồ sơ theo khu vực.')), { timeout: 10000 }))
    return mutate(path, { lat: Number(coords.latitude.toFixed(2)), lng: Number(coords.longitude.toFixed(2)) })
  }
  return <section className="dashboard-card admin-stack">
    <h2>Hiển thị khi tìm gia sư</h2>
    <p>Vị trí hiện tại được làm tròn đến khoảng 1 km để tính khoảng cách. Phụ huynh không thấy tọa độ.</p>
    <div className="admin-actions-row">
      <button className="button button--outline button--small" disabled={busy} onClick={() => save(locate)}>
        {data?.locationSaved ? 'Cập nhật vị trí' : 'Dùng vị trí gần đúng'}
      </button>
      {data?.locationSaved && <button className="button button--outline button--small" disabled={busy}
        onClick={() => save(() => mutate(path, { remove: 'location' }))}>Xóa vị trí</button>}
    </div>
    <label className="form-field">Ảnh đại diện công khai riêng (JPG hoặc PNG, tối đa 3 MB)
      <input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={e => {
        const file = e.target.files[0]
        e.target.value = ''
        if (file?.size > 3145728) setNote('Ảnh lớn hơn 3 MB.')
        else if (file) save(() => upload(path + '/photo', file))
      }} />
    </label>
    {data?.hasPhoto && <div><button className="button button--outline button--small" disabled={busy}
      onClick={() => save(() => mutate(path, { remove: 'photo' }))}>Xóa ảnh đại diện</button></div>}
    {(busy || error || note) && <p role="status">{busy ? 'Đang xử lý…' : error || note}</p>}
  </section>
}
