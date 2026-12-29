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

// 后端 /sign/info 的 userInfo 不含 jobCode：只有 jobId、jobName（身份类别：同学 / 辅导员 / 校内老师），
// roles 是角色 ID 数字数组（无名称），无法据此判定。因此按 jobName 正向匹配，jobCode 仅作兼容。
// 与 PC 端 StuSignAudit.vue 的 canCounselor / canSchoolTeacher 口径一致。
const TEACHER_JOB_NAME = /老师|教师|导师|辅导/
const SCHOOL_TEACHER_JOB_NAME = /老师|教师|导师/

function jobCodeOf(student) {
  return String(student?.jobCode ?? student?.job_code ?? '').toUpperCase()
}

function jobNameOf(student) {
  return String(student?.jobName ?? student?.job_name ?? '')
}

/** 辅导员/指导老师判定（非学生即进查看页）。student 缺省读本地缓存。 */
export function isTeacherUser(student = getStoredStudent()) {
  if (!student) return false
  const code = jobCodeOf(student)
  if (code) return code !== 'STUDENT'
  if (TEACHER_JOB_NAME.test(jobNameOf(student))) return true
  // roles 为角色 ID 数字时无法判定；兼容带名称/编码的角色对象
  const roles = readJson(STORAGE_KEYS.roles, [])
  return roles.some((role) => {
    const roleCode = String(role?.code ?? role?.jobCode ?? role?.job_code ?? '').toUpperCase()
    return /TEACHER|COUNSELOR/.test(roleCode) || TEACHER_JOB_NAME.test(String(role?.name ?? ''))
  })
}

/** 指导老师身份判定（辅导员身份类别不算，辅导员走 RelCounselorClass 探测）。 */
export function isSchoolTeacherUser(student = getStoredStudent()) {
  if (!student) return false
  const code = jobCodeOf(student)
  if (code) return code === 'COUNSELOR' ? false : code === 'SCHOOL_TEACHER'
  return SCHOOL_TEACHER_JOB_NAME.test(jobNameOf(student))
}

/** 辅导员身份类别判定（仅看身份类别，是否有辖班级绑定需另查 RelCounselorClass）。 */
export function isCounselorUser(student = getStoredStudent()) {
  if (!student) return false
  return String(jobNameOf(student)).includes('辅导')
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
