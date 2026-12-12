const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '')

let accessToken = null
let unauthorizedHandler = null

const statusMessages = {
  401: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu yêu cầu.',
  500: 'Máy chủ đang gặp lỗi. Vui lòng thử lại.',
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export function setAccessToken(token) {
  accessToken = token
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler
}

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

  const contentType = response.headers.get('content-type') || ''
  let payload = null
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json()
    } catch {
      payload = null
    }
  }

  if (!response.ok) {
    if (response.status === 401 && unauthorizedHandler) unauthorizedHandler()
    throw new ApiError(
      payload?.error?.message || statusMessages[response.status] || `Yêu cầu API thất bại (${response.status}).`,
      response.status,
      payload?.error?.code,
    )
  }

  return payload
}

export function getHealth() {
  return apiRequest('/health')
}

export function login(credentials) {
  return apiRequest('/auth/login', { method: 'POST', body: credentials })
}

export function getCurrentUser() {
  return apiRequest('/auth/me')
}

function resourceRequest(resource, path, options) {
  return apiRequest(`/${resource}${path || ''}`, options)
}

function listResource(resource, query = {}) {
  const params = new URLSearchParams({ page: '1', limit: '100', ...query })
  return resourceRequest(resource, `?${params}`)
}

function createResource(resource, body) {
  return resourceRequest(resource, '', { method: 'POST', body })
}

function updateResource(resource, id, body) {
  return resourceRequest(resource, `/${id}`, { method: 'PATCH', body })
}

function setStatus(resource, id, status) {
  return resourceRequest(resource, `/${id}/status`, { method: 'PATCH', body: { status } })
}

export function listMembers(query) {
  return listResource('members', query)
}

export function createMember(body) {
  return createResource('members', body)
}

export function updateMember(id, body) {
  return updateResource('members', id, body)
}

export function setMemberStatus(id, status) {
  return setStatus('members', id, status)
}

export function listPackages(query) {
  return listResource('packages', query)
}

export function createPackage(body) {
  return createResource('packages', body)
}

export function updatePackage(id, body) {
  return updateResource('packages', id, body)
}

export function setPackageStatus(id, status) {
  return setStatus('packages', id, status)
}

export function listTrainers(query) {
  return listResource('trainers', query)
}

export function createTrainer(body) {
  return createResource('trainers', body)
}

export function updateTrainer(id, body) {
  return updateResource('trainers', id, body)
}

export function setTrainerStatus(id, status) {
  return setStatus('trainers', id, status)
}

export function listRooms(query) {
  return listResource('rooms', query)
}

export function createRoom(body) {
  return createResource('rooms', body)
}

export function updateRoom(id, body) {
  return updateResource('rooms', id, body)
}

export function listClasses(query) {
  return listResource('classes', query)
}

export function createClass(body) {
  return createResource('classes', body)
}

export function updateClass(id, body) {
  return updateResource('classes', id, body)
}

export function setClassStatus(id, status) {
  return setStatus('classes', id, status)
}
