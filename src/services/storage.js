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

/** 辅导员/指导老师判定：jobCode 非 student 即视为老师；roles 里带老师/辅导员标识也算。 */
export function isTeacherUser() {
  const student = getStoredStudent()
  if (!student) return false
  const job = String(student.jobCode ?? student.job_code ?? '')
  if (job && job !== 'student') return true
  const roles = readJson(STORAGE_KEYS.roles, [])
  return roles.some((role) => {
    const code = String(role?.code ?? role?.jobCode ?? role?.job_code ?? '').toUpperCase()
    const name = String(role?.name ?? '')
    return /TEACHER|COUNSELOR/.test(code) || name.includes('老师') || name.includes('辅导')
  })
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
