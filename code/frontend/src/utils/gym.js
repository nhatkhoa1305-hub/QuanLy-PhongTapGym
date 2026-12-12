export const views = {
  dashboard: 'Tổng quan',
  members: 'Hội viên',
  packages: 'Gói dịch vụ',
  rooms: 'Phòng tập',
  subscriptions: 'Đăng ký & gia hạn gói',
  classes: 'Lớp tập & lịch học',
  trainers: 'Huấn luyện viên',
  registrations: 'Đăng ký lớp',
  history: 'Lịch sử hội viên',
  reports: 'Báo cáo',
  users: 'Phân quyền',
}

export const emptyState = {
  members: [],
  packages: [],
  trainers: [],
  classes: [],
  rooms: [],
  subscriptions: [],
  registrations: [],
  users: [],
  logs: [],
}

export function todayText() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function dateOffset(start, days) {
  const date = new Date(`${start}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + Number(days))
  return date.toISOString().slice(0, 10)
}

export function money(value) {
  return `${Number(value || 0).toLocaleString('vi-VN')} đ`
}

export function dateText(value) {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString('vi-VN') : '—'
}

export function generateId(prefix, records, key = 'id') {
  let suffix = records.length + 1
  let id = `${prefix}${String(suffix).padStart(4, '0')}`
  while (records.some((record) => record[key] === id)) {
    suffix += 1
    id = `${prefix}${String(suffix).padStart(4, '0')}`
  }
  return id
}

export function filtered(records, values, searchTerm = '') {
  const term = searchTerm.trim().toLocaleLowerCase('vi')
  return term
    ? records.filter((record) => values(record).some((value) => String(value || '').toLocaleLowerCase('vi').includes(term)))
    : records
}

export function getMember(data, id) { return data.members.find((member) => member.id === id) }
export function getPackage(data, id) { return data.packages.find((item) => item.id === id) }
export function getTrainer(data, id) { return data.trainers.find((trainer) => trainer.id === id) }
export function getClass(data, id) { return data.classes.find((item) => item.id === id) }
export function memberName(data, id) { return getMember(data, id)?.name || 'Hội viên không tồn tại' }
export function trainerName(data, id) { return getTrainer(data, id)?.name || 'Chưa phân công' }
export function packageName(data, id) { return getPackage(data, id)?.name || 'Gói đã ngừng' }

export function subscriptionStatus(subscription, today = todayText()) {
  if (subscription.cancelled) return 'Đã hủy'
  if (subscription.startDate > today) return 'Chưa bắt đầu'
  if (subscription.endDate < today) return 'Hết hạn'
  const remaining = Math.ceil((Date.parse(`${subscription.endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
  return remaining <= 7 ? 'Sắp hết hạn' : 'Hiệu lực'
}

export function currentSubscription(data, memberId) {
  return data.subscriptions.find((item) => item.memberId === memberId && subscriptionStatus(item) === 'Hiệu lực')
    || data.subscriptions.find((item) => item.memberId === memberId && subscriptionStatus(item) === 'Sắp hết hạn')
}

export function registrationCount(data, classId) {
  const classItem = data.classes.find((item) => item.id === classId)
  if (classItem?.registeredCount !== undefined) return classItem.registeredCount
  return data.registrations.filter((item) => item.classId === classId && item.status === 'Đã đăng ký').length
}

export function classStatus(data, item) {
  const count = registrationCount(data, item.id)
  if (!item.active) return 'Ngừng mở'
  if (count >= item.capacity) return 'Đã đầy'
  if (count / item.capacity >= 0.8) return 'Sắp đầy'
  return 'Còn chỗ'
}

export function canManage(section, role) {
  if (role === 'Quản lý') return true
  if (role === 'Lễ tân') return ['members', 'subscriptions', 'registrations', 'history'].includes(section)
  return false
}

export function roleDescription(role) {
  return ({
    'Quản lý': 'Toàn quyền quản lý danh mục, tài khoản, lớp và báo cáo.',
    'Lễ tân': 'Quản lý hội viên, đăng ký gói và đăng ký lớp.',
    'Huấn luyện viên': 'Tra cứu lớp, lịch dạy và danh sách học viên.',
    'Hội viên': 'Vai trò chỉ xem; không được thay đổi dữ liệu quản lý.',
  })[role]
}

export function getFormFields(type, record, data) {
  const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'].map((value) => ({ value, label: value }))
  const optionList = (items, labelOf) => items.map((item) => ({ value: item.id, label: labelOf(item) }))
  const schemas = {
    member: [
      { label: 'Mã hội viên', name: 'memberCode', type: 'text', value: record.code || generateId('HV', data.members, 'code'), required: true, readOnly: Boolean(record.id) },
      { label: 'Ngày tham gia', name: 'joinedAt', type: 'date', value: record.joinedAt || todayText(), required: true },
      { label: 'Họ tên', name: 'fullName', type: 'text', value: record.name, required: true },
      { label: 'Số điện thoại', name: 'phone', type: 'tel', value: record.phone, required: true },
      { label: 'Email', name: 'email', type: 'email', value: record.email },
    ],
    package: [
      { label: 'Mã gói', name: 'id', type: 'text', value: record.id || generateId('GOI', data.packages), required: true, readOnly: Boolean(record.id) },
      { label: 'Tên gói', name: 'name', type: 'text', value: record.name, required: true },
      { label: 'Giá (đồng)', name: 'price', type: 'number', value: record.price, required: true, min: 1 },
      { label: 'Thời hạn (ngày)', name: 'durationDays', type: 'number', value: record.durationDays, required: true, min: 1 },
    ],
    trainer: [
      { label: 'Mã HLV', name: 'id', type: 'text', value: record.id || generateId('HLV', data.trainers), required: true, readOnly: Boolean(record.id) },
      { label: 'Họ tên', name: 'name', type: 'text', value: record.name, required: true },
      { label: 'Chuyên môn', name: 'specialty', type: 'text', value: record.specialty, required: true },
      { label: 'Điện thoại', name: 'phone', type: 'tel', value: record.phone, required: true },
    ],
    room: [
      { label: 'Tên phòng', name: 'name', type: 'text', value: record.name, required: true },
      { label: 'Sức chứa', name: 'capacity', type: 'number', value: record.capacity || 20, required: true, min: 1 },
    ],
    class: [
      { label: 'Mã lớp', name: 'id', type: 'text', value: record.id || generateId('LOP', data.classes), required: true, readOnly: Boolean(record.id) },
      { label: 'Tên lớp', name: 'name', type: 'text', value: record.name, required: true },
      { label: 'Huấn luyện viên', name: 'trainerId', type: 'select', value: record.trainerId || '', options: optionList(data.trainers.filter((item) => item.active || item.id === record.trainerId), (item) => `${item.name} · ${item.specialty}`), required: true },
      { label: 'Phòng tập', name: 'roomId', type: 'select', value: record.roomId || '', options: optionList(data.rooms, (item) => `${item.name} · sức chứa ${item.capacity}`), required: true },
      { label: 'Ngày học', name: 'day', type: 'select', value: record.day || 'Thứ 2', options: days, required: true },
      { label: 'Giờ bắt đầu', name: 'start', type: 'time', value: record.start || '18:00', required: true },
      { label: 'Giờ kết thúc', name: 'end', type: 'time', value: record.end || '19:00', required: true },
      { label: 'Sức chứa', name: 'capacity', type: 'number', value: record.capacity || 20, required: true, min: 1 },
    ],
    subscription: [
      { label: 'Hội viên', name: 'memberId', type: 'select', value: record.memberId || '', options: optionList(data.members.filter((item) => item.active), (item) => `${item.name} · ${item.id}`), required: true },
      { label: 'Gói dịch vụ', name: 'packageId', type: 'select', value: record.packageId || '', options: optionList(data.packages.filter((item) => item.active), (item) => `${item.name} · ${money(item.price)}`), required: true },
      { label: 'Ngày bắt đầu', name: 'startDate', type: 'date', value: record.startDate || todayText(), required: true },
    ],
    registration: [
      { label: 'Hội viên', name: 'memberId', type: 'select', value: record.memberId || '', options: optionList(data.members.filter((item) => item.active), (item) => `${item.name} · ${item.id}`), required: true },
      { label: 'Lớp tập', name: 'classId', type: 'select', value: record.classId || '', options: optionList(data.classes.filter((item) => item.active && (item.id === record.classId || registrationCount(data, item.id) < item.capacity)), (item) => `${item.name} · ${registrationCount(data, item.id)}/${item.capacity} · ${item.day} ${item.start}`), required: true },
      { label: 'Ngày đăng ký', name: 'date', type: 'date', value: record.date || todayText(), required: true },
    ],
    user: [
      { label: 'Tên đăng nhập', name: 'username', type: 'text', value: '', required: true },
      { label: 'Họ tên', name: 'name', type: 'text', value: '', required: true },
      { label: 'Vai trò', name: 'role', type: 'select', value: 'Lễ tân', options: roles.map((value) => ({ value, label: value })), required: true },
    ],
  }
  return schemas[type] || []
}

export function exportReport(data) {
  const rows = [['Loại', 'Tên', 'Số lượng', 'Sức chứa', 'Còn chỗ']]
  data.packages.forEach((item) => rows.push(['Gói', item.name, data.subscriptions.filter((subscription) => subscription.packageId === item.id && ['Hiệu lực', 'Sắp hết hạn'].includes(subscriptionStatus(subscription))).length, '', '']))
  data.classes.forEach((item) => rows.push(['Lớp', item.name, registrationCount(data, item.id), item.capacity, Math.max(item.capacity - registrationCount(data, item.id), 0)]))
  const csv = `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n')}`
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  link.download = 'corefit-bao-cao.csv'
  link.click()
  URL.revokeObjectURL(link.href)
}