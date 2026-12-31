const paths = {
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
  edit: ['m15 5 4 4', 'm4 20 4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z'],
  trash: ['M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'],
  report: ['M12 8v5M12 17h.01', 'm12 3 10 18H2L12 3Z'],
  search: ['M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z', 'm15 15 6 6'],
  chat: ['M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 1 1 17-5Z'],
  cap: ['m2 9 10-5 10 5-10 5L2 9Z', 'M6 11v6c4 3 8 3 12 0v-6M22 9v8'],
  shield: ['m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z', 'm8 12 3 3 5-6'],
  coins: ['M18 7c0 2-3 4-7 4S4 9 4 7s3-4 7-4 7 2 7 4ZM4 7v5c0 2 3 4 7 4h1M4 12v5c0 2 3 4 7 4', 'M18 13v8m-3-4 3-4 3 4'],
  settings: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'm9 3 1-2h4l1 2 3 2 2 1v4l-2 1v3l2 1v4l-2 1-3 2-1 2h-4l-1-2-3-2-2-1v-4l2-1v-3l-2-1V6l2-1 3-2Z'],
  home: ['m3 10 9-7 9 7v11H3V10Z', 'M9 21v-8h6v8'],
  users: ['M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z', 'M4 21v-2a8 8 0 0 1 16 0v2'],
  file: ['M5 2h9l5 5v15H5V2Z', 'M14 2v6h5M8 12h8M8 16h8'],
  support: ['M3 14v-3a9 9 0 0 1 18 0v3M3 12h4v8H3v-8ZM17 12h4v8h-4v-8Z', 'M21 20c0 2-4 2-7 2'],
  history: ['M3 4v5h5M3 9a9 9 0 1 1 0 7', 'M12 7v6l4 2'],
  calendar: ['M4 5h16v16H4V5ZM4 10h16M8 2v6M16 2v6'],
  connect: ['M9 15 15 9M8 17l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 7l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0'],
}
export function iconForAction(label = '') {
  if (/xóa|vô hiệu/i.test(label)) return 'trash'
  if (/chỉnh|sửa/i.test(label)) return 'edit'
  if (/báo cáo|ẩn|từ chối|đóng/i.test(label)) return 'report'
  if (/khôi phục|lịch sử/i.test(label)) return 'history'
  return 'eye'
}
export default function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{(paths[name] || paths.file).map((d, index) => <path d={d} key={index} />)}</svg>
}
