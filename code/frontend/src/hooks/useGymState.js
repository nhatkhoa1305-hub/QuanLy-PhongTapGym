import { useEffect, useState } from 'react'
import {
  createClass,
  createMember,
  createPackage,
  createRoom,
  createTrainer,
  listClasses,
  listMembers,
  listPackages,
  listRooms,
  listTrainers,
  setClassStatus,
  setMemberStatus,
  setPackageStatus,
  setTrainerStatus,
  updateClass,
  updateMember,
  updatePackage,
  updateRoom,
  updateTrainer,
} from '../api/client.js'
import {
  canManage,
  currentSubscription,
  dateOffset,
  exportReport,
  generateId,
  getClass,
  getFormFields,
  getMember,
  getPackage,
  getTrainer,
  emptyState,
  memberName,
  registrationCount,
  subscriptionStatus,
  todayText,
} from '../utils/gym.js'

const createTypes = {
  members: 'member',
  packages: 'package',
  classes: 'class',
  trainers: 'trainer',
  rooms: 'room',
  users: 'user',
  subscriptions: 'subscription',
  registrations: 'registration',
}

const collections = {
  member: 'members',
  package: 'packages',
  trainer: 'trainers',
  class: 'classes',
  room: 'rooms',
  registration: 'registrations',
}

const sections = {
  member: 'members',
  package: 'packages',
  trainer: 'trainers',
  class: 'classes',
  room: 'rooms',
  subscription: 'subscriptions',
  registration: 'registrations',
  user: 'users',
}

const weekdayLabels = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']

function mapMember(item) {
  return {
    id: item.id,
    code: item.memberCode,
    joinedAt: item.joinedAt,
    name: item.fullName,
    phone: item.phone,
    email: item.email,
    birthDate: item.birthDate,
    gender: item.gender,
    address: item.address,
    active: item.status === 'ACTIVE',
  }
}

function mapPackage(item) {
  return {
    id: item.id,
    name: item.name,
    price: Number(item.price),
    durationDays: item.durationDays,
    benefits: item.benefits,
    active: item.status === 'AVAILABLE',
  }
}

function mapTrainer(item) {
  return {
    id: item.id,
    name: item.fullName,
    phone: item.phone,
    email: item.email,
    specialty: item.specialty,
    active: item.status === 'ACTIVE',
  }
}

function mapRoom(item) {
  return {
    id: item.id,
    name: item.name,
    capacity: item.capacity,
  }
}

function mapClass(item) {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    trainerId: item.trainerId,
    roomId: item.roomId,
    day: weekdayLabels[item.weekday - 1],
    start: item.startTime.slice(0, 5),
    end: item.endTime.slice(0, 5),
    capacity: item.capacity,
    registeredCount: item.registeredCount,
    active: item.status === 'OPEN',
  }
}

function addActivity(data, action, detail) {
  data.logs.unshift({ id: crypto.randomUUID(), action, detail, at: new Date().toISOString() })
  data.logs = data.logs.slice(0, 300)
}

function errorMessage(message) {
  return { message, type: 'error', id: Date.now() }
}

export default function useGymState(role) {
  const [data, setData] = useState(emptyState)
  const [currentView, setCurrentView] = useState('dashboard')
  const [searchTerm, setSearchTerm] = useState('')
  const [dialog, setDialog] = useState(null)
  const [toast, setToast] = useState(null)
  const [historyMemberId, setHistoryMemberId] = useState('')
  const [rosterClassId, setRosterClassId] = useState('')

  useEffect(() => {
    if (!role) return undefined
    let active = true

    Promise.all([
      listMembers(),
      listPackages(),
      listTrainers(),
      listRooms(),
      listClasses(),
    ])
      .then(([members, packages, trainers, rooms, classes]) => {
        if (!active) return
        setData((previous) => ({
          ...previous,
          members: members.data.items.map(mapMember),
          packages: packages.data.items.map(mapPackage),
          trainers: trainers.data.items.map(mapTrainer),
          rooms: rooms.data.items.map(mapRoom),
          classes: classes.data.items.map(mapClass),
        }))
      })
      .catch((requestError) => {
        if (active) setToast(errorMessage(requestError.message))
      })

    return () => {
      active = false
    }
  }, [role])

  function notify(message, type = 'success') {
    setToast({ message, type, id: Date.now() })
  }

  function navigate(view) {
    setCurrentView(view)
    setSearchTerm('')
    setHistoryMemberId('')
    setRosterClassId('')
  }

  function openForm(type, id = '') {
    const section = sections[type]
    if (!canManage(section, role)) {
      notify('Vai trò hiện tại không được phép thực hiện thao tác này.', 'error')
      return
    }

    const collection = collections[type]
    const record = id && collection ? data[collection].find((item) => item.id === id) : {}
    const initialRecord = { ...record }
    if (type === 'subscription' && id) {
      const existing = currentSubscription(data, id)
      initialRecord.memberId = id
      initialRecord.startDate = existing ? dateOffset(existing.endDate, 1) : todayText()
    }
    setDialog({ type, record: initialRecord })
  }

  async function submitMasterData(type, record, values) {
    const editId = record.id || ''
    try {
      let response
      if (type === 'member') {
        const body = {
          memberCode: values.memberCode,
          joinedAt: values.joinedAt,
          fullName: values.fullName,
          phone: values.phone,
          email: values.email || null,
        }
        response = editId ? await updateMember(editId, body) : await createMember(body)
      } else if (type === 'package') {
        const body = {
          name: values.name,
          price: Number(values.price),
          durationDays: Number(values.durationDays),
        }
        response = editId ? await updatePackage(editId, body) : await createPackage(body)
      } else if (type === 'trainer') {
        const body = {
          fullName: values.name,
          phone: values.phone,
          specialty: values.specialty,
          email: values.email || null,
        }
        response = editId ? await updateTrainer(editId, body) : await createTrainer(body)
      } else if (type === 'room') {
        const body = {
          name: values.name,
          capacity: Number(values.capacity),
        }
        response = editId ? await updateRoom(editId, body) : await createRoom(body)
      } else {
        const body = {
          name: values.name,
          description: values.description || null,
          trainerId: values.trainerId,
          roomId: values.roomId,
          weekday: weekdayLabels.indexOf(values.day) + 1,
          startTime: values.start,
          endTime: values.end,
          capacity: Number(values.capacity),
        }
        response = editId ? await updateClass(editId, body) : await createClass(body)
      }

      const collection = collections[type]
      const mapped = {
        member: mapMember,
        package: mapPackage,
        trainer: mapTrainer,
        room: mapRoom,
        class: mapClass,
      }[type](response.data)
      setData((previous) => ({
        ...previous,
        [collection]: editId
          ? previous[collection].map((item) => item.id === editId ? mapped : item)
          : [...previous[collection], mapped],
      }))
      setDialog(null)
      notify('Đã lưu dữ liệu.')
    } catch (requestError) {
      setToast(errorMessage(requestError.message))
    }
  }

  async function submitForm(values) {
    if (!dialog) return
    const { type, record } = dialog
    const editId = record.id || ''
    if (!canManage(sections[type], role)) {
      notify('Vai trò hiện tại không được phép thực hiện thao tác này.', 'error')
      return
    }
    if (['member', 'package', 'trainer', 'room', 'class'].includes(type)) {
      await submitMasterData(type, record, values)
      return
    }

    const next = structuredClone(data)
    const targetCollection = collections[type]
    if (targetCollection) {
      const collection = next[targetCollection]
      if (collection.some((item) => item.id === values.id && item.id !== editId)) {
        setToast(errorMessage('Mã định danh đã tồn tại.'))
        return
      }
      if (type === 'class') {
        if (values.end <= values.start) {
          setToast(errorMessage('Giờ kết thúc phải sau giờ bắt đầu.'))
          return
        }
        const occupied = editId ? registrationCount(next, editId) : 0
        if (Number(values.capacity) < occupied) {
          setToast(errorMessage(`Sức chứa không thể nhỏ hơn ${occupied} hội viên đã đăng ký.`))
          return
        }
        const conflict = next.classes.some((item) => item.id !== editId && item.active && item.trainerId === values.trainerId && item.day === values.day && values.start < item.end && values.end > item.start)
        if (conflict) {
          setToast(errorMessage('Huấn luyện viên đã có lớp trùng thời gian.'))
          return
        }
      }
      const numericFields = type === 'package' ? ['price', 'durationDays'] : type === 'class' ? ['capacity'] : []
      numericFields.forEach((key) => { values[key] = Number(values[key]) })
      if (numericFields.some((key) => values[key] <= 0)) {
        setToast(errorMessage('Giá, thời hạn và sức chứa phải lớn hơn 0.'))
        return
      }
      const existing = editId ? collection.find((item) => item.id === editId) : null
      const normalized = { ...values, active: existing ? existing.active : true }
      if (existing) Object.assign(existing, normalized)
      else collection.push(normalized)
      addActivity(next, editId ? 'Cập nhật' : 'Tạo mới', `${type}: ${values.name}`)
    } else if (type === 'subscription') {
      const member = getMember(next, values.memberId)
      const packageItem = getPackage(next, values.packageId)
      if (!member?.active || !packageItem?.active) {
        setToast(errorMessage('Hội viên hoặc gói dịch vụ không còn hoạt động.'))
        return
      }
      const existing = currentSubscription(next, member.id)
      const startDate = existing && values.startDate <= existing.endDate ? dateOffset(existing.endDate, 1) : values.startDate
      next.subscriptions.push({ id: generateId('DKG', next.subscriptions), memberId: member.id, packageId: packageItem.id, startDate, endDate: dateOffset(startDate, packageItem.durationDays), cancelled: false, price: packageItem.price })
      addActivity(next, existing ? 'Gia hạn gói' : 'Đăng ký gói', `${member.name} · ${packageItem.name}`)
    } else if (type === 'registration') {
      const member = getMember(next, values.memberId)
      const classItem = getClass(next, values.classId)
      if (!member?.active || !classItem?.active) {
        setToast(errorMessage('Hội viên hoặc lớp không còn hoạt động.'))
        return
      }
      if (!next.subscriptions.some((item) => item.memberId === member.id && ['Hiệu lực', 'Sắp hết hạn'].includes(subscriptionStatus(item)))) {
        setToast(errorMessage('Hội viên cần có gói hiệu lực để đăng ký lớp.'))
        return
      }
      if (next.registrations.some((item) => item.id !== editId && item.memberId === member.id && item.classId === classItem.id && item.status === 'Đã đăng ký')) {
        setToast(errorMessage('Hội viên đã đăng ký lớp này.'))
        return
      }
      const occupied = registrationCount(next, classItem.id) - (editId && next.registrations.find((item) => item.id === editId)?.classId === classItem.id ? 1 : 0)
      if (occupied >= classItem.capacity) {
        setToast(errorMessage('Lớp đã đầy, không thể đăng ký thêm.'))
        return
      }
      if (editId) {
        const previous = next.registrations.find((item) => item.id === editId)
        if (previous) previous.status = 'Đã chuyển lớp'
      }
      next.registrations.push({ id: generateId('DKL', next.registrations), memberId: member.id, classId: classItem.id, date: values.date, status: 'Đã đăng ký' })
      addActivity(next, editId ? 'Chuyển lớp' : 'Đăng ký lớp', `${member.name} · ${classItem.name}`)
    } else if (type === 'user') {
      if (next.users.some((item) => item.username.toLowerCase() === values.username.toLowerCase())) {
        setToast(errorMessage('Tên đăng nhập đã tồn tại.'))
        return
      }
      next.users.push({ id: generateId('USR', next.users), ...values, active: true })
      addActivity(next, 'Tạo tài khoản', `${values.username} · ${values.role}`)
    }

    setData(next)
    setDialog(null)
    notify('Đã lưu dữ liệu.')
  }

  async function toggleRecord(collection, id, label) {
    if (!canManage(currentView, role)) return
    const record = data[collection].find((item) => item.id === id)
    if (!record) return
    const masterStatus = {
      members: { active: 'ACTIVE', inactive: 'INACTIVE', request: setMemberStatus, map: mapMember },
      packages: { active: 'AVAILABLE', inactive: 'INACTIVE', request: setPackageStatus, map: mapPackage },
      trainers: { active: 'ACTIVE', inactive: 'INACTIVE', request: setTrainerStatus, map: mapTrainer },
      classes: { active: 'OPEN', inactive: 'INACTIVE', request: setClassStatus, map: mapClass },
    }[collection]

    if (masterStatus) {
      try {
        const response = await masterStatus.request(id, record.active ? masterStatus.inactive : masterStatus.active)
        const mapped = masterStatus.map(response.data)
        setData((previous) => ({
          ...previous,
          [collection]: previous[collection].map((item) => item.id === id ? mapped : item),
        }))
        notify(mapped.active ? 'Đã kích hoạt.' : 'Đã chuyển sang trạng thái ngừng hoạt động.')
      } catch (requestError) {
        setToast(errorMessage(requestError.message))
      }
      return
    }

    const next = structuredClone(data)
    const localRecord = next[collection].find((item) => item.id === id)
    if (!localRecord) return
    localRecord.active = !localRecord.active
    addActivity(next, localRecord.active ? 'Kích hoạt' : 'Ngừng hoạt động', `${label}: ${localRecord.name || localRecord.username}`)
    setData(next)
    notify(localRecord.active ? 'Đã kích hoạt.' : 'Đã chuyển sang trạng thái ngừng hoạt động.')
  }

  function handleAction({ action, id, view }) {
    if (action === 'navigate') navigate(view)
    else if (action === 'create') openForm(createTypes[currentView])
    else if (action === 'edit') openForm(({ members: 'member', packages: 'package', classes: 'class', trainers: 'trainer', rooms: 'room' })[currentView], id)
    else if (action === 'toggle-member') toggleRecord('members', id, 'Hội viên')
    else if (action === 'toggle-package') toggleRecord('packages', id, 'Gói dịch vụ')
    else if (action === 'toggle-class') toggleRecord('classes', id, 'Lớp tập')
    else if (action === 'toggle-trainer') toggleRecord('trainers', id, 'Huấn luyện viên')
    else if (action === 'toggle-user') toggleRecord('users', id, 'Tài khoản')
    else if (action === 'member-history') {
      setCurrentView('history')
      setSearchTerm('')
      setHistoryMemberId(id)
    } else if (action === 'class-roster') setRosterClassId(id)
    else if (action === 'trainer-schedule') {
      setCurrentView('classes')
      setRosterClassId('')
      setSearchTerm(getTrainer(data, id)?.name || '')
    } else if (action === 'renew') openForm('subscription', id)
    else if (action === 'change-registration') openForm('registration', id)
    else if (action === 'cancel-registration') {
      const next = structuredClone(data)
      const registration = next.registrations.find((item) => item.id === id)
      if (!registration) return
      registration.status = 'Đã hủy'
      addActivity(next, 'Hủy đăng ký lớp', `${memberName(next, registration.memberId)} · ${getClass(next, registration.classId)?.name || ''}`)
      setData(next)
      notify('Đã hủy đăng ký và giải phóng chỗ trong lớp.')
    } else if (action === 'export-report') exportReport(data)
    else if (action === 'back-to-classes') setRosterClassId('')
  }

  const formFields = dialog ? getFormFields(dialog.type, dialog.record, data) : []

  return {
    data,
    currentView,
    role,
    searchTerm,
    setSearchTerm,
    dialog,
    formFields,
    toast,
    setToast,
    historyMemberId,
    rosterClassId,
    selectHistoryMember: setHistoryMemberId,
    navigate,
    handleAction,
    openForm,
    closeDialog: () => setDialog(null),
    submitForm,
    canManage: (section = currentView) => canManage(section, role),
  }
}