import router from '@/router'
import { API_BASE_URL as DEFAULT_API_BASE_URL } from '../../config.js'
import {
  clearLoginState,
  getToken,
  setStoredRoles,
  setStoredStudent,
  setToken
} from './storage'

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL

let redirectingToLogin = false

function normalizeListData(data) {
  if (data == null) return data
  if (Array.isArray(data.content)) return data.content
  if (Array.isArray(data.records)) return data.records
  return data
}

function handleUnauthorized() {
  clearLoginState()
  if (redirectingToLogin) return
  redirectingToLogin = true
  router.replace({ name: 'login' }).finally(() => {
    redirectingToLogin = false
  })
}

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) return response.json()
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { message: text }
  }
}

async function request(options) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  }
  const token = getToken()
  if (token && options.requiresAuth !== false && !headers['X-Token']) {
    headers['X-Token'] = token
  }

  let response
  try {
    response = await fetch(`${API_BASE_URL}${options.url}`, {
      method: options.method || 'GET',
      headers,
      credentials: 'include',
      body: options.data === undefined ? undefined : JSON.stringify(options.data)
    })
  } catch {
    throw new Error('网络异常，请稍后重试')
  }

  const data = await parseResponse(response)
  const isUnauthorized = response.status === 401 || data?.code === 401 || data?.status === 4007
  if (options.requiresAuth !== false && isUnauthorized) {
    handleUnauthorized()
    throw new Error(data?.message || data?.msg || '登录已失效，请重新登录')
  }

  if (response.ok && (options.acceptAny2xx || data?.status === 200)) {
    if (options.raw) return data
    return normalizeListData(data?.data)
  }

  throw new Error(data?.message || data?.msg || `请求失败 (${response.status})`)
}

export async function login(account, password) {
  const token = await request({
    url: '/sign/login',
    method: 'POST',
    data: {
      account: String(account).trim(),
      password: String(password).trim(),
      rememberMe: false
    },
    requiresAuth: false
  })
  // NewBack authenticates subsequent requests with the Shiro session cookie.
  // Older deployments may still return a real token, but "login success" is
  // only a success marker and must not be sent back as X-Token.
  if (token != null && token !== '' && token !== 'login success') setToken(token)
  else setToken('')

  const session = mapUserInfo(await request({ url: '/sign/info' }))
  if (!session) throw new Error('验证失败，请重新登录')

  setStoredStudent(session.student)
  setStoredRoles(session.roles)
  return session
}

function mapUserInfo(info) {
  const userInfo = info?.userInfo || {}
  if (!userInfo.id) return null
  const student = {
    ...userInfo,
    studentNo: userInfo.account || '',
    name: userInfo.name || userInfo.nickName || ''
  }
  return {
    student,
    roles: Array.isArray(info?.roles) ? info.roles : [],
    menuList: info?.menuList || []
  }
}

// 静默探活：检测服务端会话是否仍然有效（统一认证登录过、PC 端登录后换端打开等场景）。
// requiresAuth:false 避免未登录时触发踢回登录页的副作用；成功时同步本地学生与角色缓存。
export async function probeSession() {
  try {
    const session = mapUserInfo(await request({ url: '/sign/info', requiresAuth: false }))
    if (session?.student?.id) {
      setStoredStudent(session.student)
      setStoredRoles(session.roles)
    }
    return session
  } catch {
    return null
  }
}

// 统一认证入口（同域反代路径），带上 target=h5 以便服务端回调跳回 H5 打卡端
export function getCasEntryUrl() {
  return `${API_BASE_URL}/sign/casLogin?target=h5`
}

export function logout() {
  return request({ url: '/sign/logout', method: 'POST', acceptAny2xx: true }).finally(clearLoginState)
}

export function getStudentPosts(studentId) {
  return request({
    url: '/common/getSomeRecords/ViewVerifyProcessRelStuInternshipPostMerge',
    method: 'POST',
    data: { studentId: String(studentId), sort: 'id', order: 'DESC', page: 1, size: 100 }
  })
}

export function getSignProcess(internshipId) {
  return request({
    url: '/common/getSomeRecords/ViewRelProcessInternship',
    method: 'POST',
    data: { internshipId, processTypeCode: 'STUDENT_SIGN', sort: 'id', order: 'DESC', page: 1, size: 1 }
  })
}

export function getSignRecords(studentId, stuInternshipId) {
  return request({
    url: '/common/getSomeRecords/ViewVerifyMainSignMerge',
    method: 'POST',
    data: { studentId, stuInternshipId, sort: 'id', order: 'DESC', page: 1, size: 500 }
  })
}

export function saveMainSign(record) {
  return request({
    url: '/common/saveOneRecord?tblName=MainSign',
    method: 'PUT',
    data: record
  })
}

export async function uploadSignPhoto(file, signId) {
  const formData = new FormData()
  formData.append('files', file)
  formData.append('relationIds', String(signId))
  formData.append('tableName', 'MainSign')

  const headers = {}
  const token = getToken()
  if (token) headers['X-Token'] = token

  let response
  try {
    response = await fetch(`${API_BASE_URL}/common/minio/upload`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: formData
    })
  } catch {
    throw new Error('照片上传失败')
  }

  const data = await parseResponse(response)
  const isUnauthorized = response.status === 401 || data?.code === 401 || data?.status === 4007
  if (isUnauthorized) {
    handleUnauthorized()
    throw new Error(data?.message || data?.msg || '登录已失效，请重新登录')
  }
  if (response.ok && data?.status === 200) return data
  throw new Error(data?.message || data?.msg || '照片上传失败')
}

export function updateMainSignImage(signId, imgId) {
  return request({
    url: '/common/saveOneRecord?tblName=MainSign',
    method: 'PUT',
    data: { id: signId, imgId }
  })
}

export function updateSignAuditStatus(auditId) {
  return request({
    url: '/common/saveOneRecord?tblName=MainVerifyProcess',
    method: 'PUT',
    data: { id: Number(auditId), isAudit: 0 }
  })
}

export function submitSignAudit(signId, internshipId, autoPass = false) {
  const node = { signId: Number(signId), autoPass }
  if (internshipId != null && internshipId !== '') node.internshipId = Number(internshipId)
  return request({
    url: '/main-sign/submit-audit',
    method: 'POST',
    data: { node }
  })
}

// ---------- 辅导员 / 指导老师：学生打卡查看与提醒 ----------
// 后端按登录用户 + viewRole 强制裁剪范围；不传 viewRole 时后端自动判别（先辅导员后导师）。

/** 学生打卡出勤统计（含 NONE 应打未打补齐）。raw 保留 summary/page 信封。searchKey.page/size 控制分页。 */
export function getSignAttendanceStats(searchKey) {
  const { page, size, ...filters } = searchKey || {}
  return request({
    url: '/main-sign/attendance-stats',
    method: 'POST',
    data: { node: { searchKey: filters, pageInfo: { page: page || 1, size: size || 500 } } },
    raw: true
  })
}

/** 打卡明细（ViewMainSign）：当日每条打卡的类型/地址/照片/时间。 */
export function getSignAttendanceDetails(searchKey) {
  return request({
    url: '/main-sign/attendance-details',
    method: 'POST',
    data: { node: { searchKey, pageInfo: { page: 1, size: 100 } } },
    raw: true
  })
}

/** 定位坐标转文字地址（后端代理高德；未配置 key / 失败时抛错，由调用方兜底显示）。 */
export async function getGeoAddress(lat, lng) {
  try {
    const data = await request({
      url: `/main-sign/geo-address?lat=${lat}&lng=${lng}`,
      method: 'GET'
    })
    return data?.address || null
  } catch {
    return null
  }
}

/** 提醒未打卡名单（含联系电话）：只读不发送，范围与统计一致。 */
export function getSignRemindTargets(searchKey) {
  return request({
    url: '/main-sign/remind-targets',
    method: 'POST',
    data: { node: { searchKey } },
    raw: true
  })
}

/** 向未完成打卡的学生发送提醒；消息中心未配置时后端返回 dryRun。 */
export function sendSignRemind(searchKey) {
  return request({
    url: '/main-sign/remind-incomplete',
    method: 'POST',
    data: { node: { searchKey } }
  })
}

/** 辅导员所辖班级（ViewRelCounselorClass）。 */
export function getCounselorClasses(counselorId) {
  return request({
    url: '/common/getSomeRecords/ViewRelCounselorClass',
    method: 'POST',
    data: { counselorId, page: 1, size: 500 }
  })
}

/** 指导老师的实习项目（ViewVerifyProcessRelIntTeacherStudentMerge，与 PC 端一致）。 */
export function getTeacherProjects(teacherId) {
  return request({
    url: '/common/getSomeRecords/ViewVerifyProcessRelIntTeacherStudentMerge',
    method: 'POST',
    data: { teacherId, page: 1, size: 500 }
  })
}

// ---------- 学生：自主实习申请（与 PC 端 StuSelfDeclaration 同一套后端接口） ----------

/** 通用视图查询（/common/getSomeRecords/{view}，body 即查询条件 + sort/order/page/size）。 */
export function getSomeRecordsView(view, data) {
  return request({
    url: `/common/getSomeRecords/${view}`,
    method: 'POST',
    data
  })
}

/** 通用文件上传（multipart，与打卡照片同一接口）。返回原始信封。 */
export async function uploadFiles(files, relationIds, tableName) {
  const formData = new FormData()
  files.forEach((file) => formData.append('files', file))
  formData.append('relationIds', String(relationIds))
  formData.append('tableName', tableName)

  const headers = {}
  const token = getToken()
  if (token) headers['X-Token'] = token

  let response
  try {
    response = await fetch(`${API_BASE_URL}/common/minio/upload`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: formData
    })
  } catch {
    throw new Error('附件上传失败')
  }

  const data = await parseResponse(response)
  const isUnauthorized = response.status === 401 || data?.code === 401 || data?.status === 4007
  if (isUnauthorized) {
    handleUnauthorized()
    throw new Error(data?.message || data?.msg || '登录已失效，请重新登录')
  }
  if (response.ok && data?.status === 200) return data
  throw new Error(data?.message || data?.msg || '附件上传失败')
}

/** 附件列表（SysOssFile）。 */
export function getOssFiles(relationId, tableName) {
  return request({
    url: '/common/getSomeRecords/SysOssFile',
    method: 'POST',
    data: { relationIds: relationId, tableName, sort: 'id', order: 'ASC' }
  })
}

/** 删除已上传附件。 */
export function deleteOssFiles(ids) {
  const idList = Array.isArray(ids) ? ids.join(',') : ids
  return request({
    url: `/common/minio/deleteFile?ossFileIds=${idList}`,
    method: 'DELETE'
  })
}

/** 提交/重投自主实习申请。返回 { relStuInternshipPostId, isAudit, verifyTypeId, created }。 */
export function applySelfInternship(node) {
  return request({
    url: '/internshipProcess/applySelfInternship',
    method: 'POST',
    data: { node }
  })
}

/** 编辑已通过的自主实习申请。 */
export function updateApprovedSelfInternship(node) {
  return request({
    url: '/internshipProcess/updateApprovedSelfInternship',
    method: 'POST',
    data: { node }
  })
}

/** 自主实习的指导老师 / 辅导员联系方式。返回 { teacher, counselor }。 */
export function selfInternshipContacts(relationId) {
  return request({
    url: '/internshipProcess/selfInternshipContacts',
    method: 'POST',
    data: { node: { relationId } }
  })
}
