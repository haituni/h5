const STORAGE_KEYS = {
  student: 'student',
  currentPost: 'currentPost',
  roles: 'roles',
  token: 'api_token'
}

function readJson(key, fallback) {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

export function getStoredStudent() {
  return readJson(STORAGE_KEYS.student, null)
}

export function setStoredStudent(student) {
  localStorage.setItem(STORAGE_KEYS.student, JSON.stringify(student))
}

export function setStoredRoles(roles) {
  localStorage.setItem(STORAGE_KEYS.roles, JSON.stringify(roles))
}

export function getToken() {
  return localStorage.getItem(STORAGE_KEYS.token) || ''
}

export function setToken(token) {
  localStorage.setItem(STORAGE_KEYS.token, String(token))
}

export function clearLoginState() {
  Object.values(STORAGE_KEYS).forEach(key => localStorage.removeItem(key))
}
