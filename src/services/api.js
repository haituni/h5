import CryptoJS from 'crypto-js'
import router from '@/router'
import { API_BASE_URL as DEFAULT_API_BASE_URL } from '../../config.js'
import { LEAVE_TABLE_NAME } from './constants'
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

// 部分部署环境的接入层（nginx / WAF）会禁用 PUT/DELETE 请求方法：请求不达后端、连接被直接挂断，
// 前端只能看到 fetch 抛出的「网络异常」。这类环境可退回 POST 版等价接口（同一套后端保存/软删逻辑）：
//   保存：PUT /common/saveOneRecord → POST /dataList/editOneNode（内部同样是 iCommonService.saveOneRecord）
//   软删：DELETE /common/deleteRecordByDelflag → POST /dataList/delOneOrManyNodes（deleteByIdIn = set isDeleted=true）
// 服务器恢复放行 PUT/DELETE 后，优先路径自动恢复，兜底不会触发。
const isFetchLevelError = (error) => error instanceof Error && error.message === '网络异常，请稍后重试'

async function saveOneRecordWithFallback(table, node) {
  try {
    return await request({ url: `/common/saveOneRecord?tblName=${table}`, method: 'PUT', data: node })
  } catch (error) {
    if (!isFetchLevelError(error)) throw error
    return editOneNode(table, node)
  }
}

async function deleteByDelflagWithFallback(table, id) {
  try {
    return await request({ url: `/common/deleteRecordByDelflag?tblName=${table}&id=${id}`, method: 'DELETE' })
  } catch (error) {
    if (!isFetchLevelError(error)) throw error
    return deleteNodes(table, [id])
  }
}

export function saveMainSign(record) {
  return saveOneRecordWithFallback('MainSign', record)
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
  return saveOneRecordWithFallback('MainSign', { id: signId, imgId })
}

export function updateSignAuditStatus(auditId) {
  return saveOneRecordWithFallback('MainVerifyProcess', { id: Number(auditId), isAudit: 0 })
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

/**
 * 导出本人管理的实习信息（xlsx，与 PC 端同一接口）。viewRole: COUNSELOR | SCHOOL_TEACHER。
 * 后端成功时返回文件流，失败时返回 JSON；request() 只解析 JSON，故这里单独处理为 Blob。
 */
export async function exportManagedInternships(viewRole) {
  const headers = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (token) headers['X-Token'] = token

  let response
  try {
    response = await fetch(`${API_BASE_URL}/main-sign/export-managed-internships`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({ viewRole })
    })
  } catch {
    throw new Error('网络异常，请稍后重试')
  }

  if (response.status === 401) {
    handleUnauthorized()
    throw new Error('登录已失效，请重新登录')
  }
  const contentType = response.headers.get('content-type') || ''
  if (!response.ok || contentType.includes('application/json')) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.message || data?.msg || `导出失败 (${response.status})`)
  }
  return response.blob()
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

// ---------- 参数加密（与 PC 端 rsaEncrypt.js 一致） ----------
// 后端部分接口（/dataList/*、/internshipPost/StuSelPost）要求参数为 AES 密文：
// 先 POST /common/getKey 取一次性密钥（用后即焚、5 分钟过期），
// 完整密钥 = key + 两位索引 + reverse(key)，AES/ECB/PKCS7 加密后把两位索引拼在密文末尾。

async function getEncryptedKey() {
  const data = await request({ url: '/common/getKey', method: 'POST' })
  const index = Number(data?.value)
  if (!data?.key || !Number.isInteger(index)) throw new Error('获取加密密钥失败')
  const suffix = index > 9 ? String(index) : `0${index}`
  const wholeKey = `${data.key}${suffix}${String(data.key).split('').reverse().join('')}`
  return { key: CryptoJS.enc.Utf8.parse(wholeKey), suffix }
}

/** 单个参数加密。每个密钥只能用一次，因此每次调用都重新取密钥。 */
export async function encryptKeyword(word) {
  const { key, suffix } = await getEncryptedKey()
  const encrypted = CryptoJS.AES.encrypt(CryptoJS.enc.Utf8.parse(String(word)), key, {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.Pkcs7
  })
  return encrypted.toString() + suffix
}

// ---------- 学生：岗位报名（与 PC 端 StuApplyPost 同一套后端接口） ----------

/**
 * 报名 / 退回岗位，三个参数均需加密。
 * 报名：oldPostId=0，newPostId=岗位ID；退回：oldPostId=岗位ID，newPostId=0。
 * 返回 { isAudit, verifyTypeId }：NO_VERIFY 流程直接 PASS(1)，否则 SUBMIT(0)。
 */
export async function stuSelectPost(studentId, oldPostId, newPostId) {
  // 密钥用后即焚，串行获取避免并发争抢同一槽位
  const StudentId = await encryptKeyword(studentId)
  const oldPostIdEnc = await encryptKeyword(oldPostId)
  const newPostIdEnc = await encryptKeyword(newPostId)
  return request({
    url: '/internshipPost/StuSelPost',
    method: 'POST',
    data: { StudentId, oldPostId: oldPostIdEnc, newPostId: newPostIdEnc }
  })
}

/** 通用单条保存（/dataList/editOneNode），表名加密、数据体明文。 */
export async function editOneNode(table, node) {
  const keyWords = await encryptKeyword(table)
  return request({ url: '/dataList/editOneNode', method: 'POST', data: { keyWords, node } })
}

/** 通用删除（/dataList/delOneOrManyNodes），表名与 id 列表（逗号拼接）均加密。 */
export async function deleteNodes(table, ids) {
  const keyWords = await encryptKeyword(table)
  const idsEnc = await encryptKeyword(ids.join(','))
  return request({ url: '/dataList/delOneOrManyNodes', method: 'POST', data: { keyWords, ids: idsEnc } })
}

/**
 * 带操作符的通用查询（/dataList/getSomeRecords，与 PC 端 listAPI.getSomeRecords 一致）。
 * /common/getSomeRecords 只支持等值条件；按「审核人包含我」(FIND_IN)、「ID 列表」(IN)、时间区间等查询需走这里。
 * 表名、searchKey、reg 三段分别加密，返回记录数组。
 *
 * @param {string} view 视图/表名
 * @param {object} searchKey 查询条件
 * @param {object} reg 每个条件的操作符，见 constants.SEARCH_OPERATOR
 * @param {{ page?: number, size?: number, sort?: string, order?: 'ASC'|'DESC' }} options
 */
export async function queryEncrypted(view, searchKey = {}, reg = {}, { page = 1, size = 500, sort = 'id', order = 'DESC' } = {}) {
  // 密钥用后即焚，串行获取避免并发争抢同一槽位
  const keyWords = await encryptKeyword(view)
  const searchKeyEnc = await encryptKeyword(JSON.stringify(searchKey))
  const regEnc = await encryptKeyword(JSON.stringify(reg))
  return request({
    url: '/dataList/getSomeRecords',
    method: 'POST',
    data: {
      keyWords,
      searchKey: searchKeyEnc,
      reg: regEnc,
      pageInfo: { page, size },
      sort: { properties: sort, direction: order }
    }
  })
}

/** 按 delflag 软删除单条记录（/common/deleteRecordByDelflag；服务器禁 DELETE 时自动退回 delOneOrManyNodes）。 */
export function deleteRecordByDelflag(table, id) {
  return deleteByDelflagWithFallback(table, id)
}

// ---------- 请假（与 PC 端 MainLeave.vue / MainLeaveAudit.vue 同一套后端接口） ----------

/** 新增/编辑请假单。node 需带 stuInternshipId、startTime、endTime、remarks 及项目的请假审核配置。 */
export function saveLeave(node) {
  return saveOneRecordWithFallback(LEAVE_TABLE_NAME, node)
}

/** 提交请假审核：在已保存的请假单上创建首条待审核记录；已提交/已通过时后端幂等跳过。 */
export function submitLeaveAudit(leaveId) {
  return request({ url: '/main-leave/submit-audit', method: 'POST', data: { node: { leaveId: Number(leaveId) } } })
}

/** 删除请假单（仅「待提交」状态可删，审核行需先另行清掉）。 */
export function deleteLeave(leaveId) {
  return deleteRecordByDelflag(LEAVE_TABLE_NAME, leaveId)
}

// ---------- 实习日志（与 PC 端 UploadInternshipReport / ReviewInternshipReport 同一套后端接口） ----------

/** 日志附件在 SysOssFile 中的关联表名（后端约定为小写蛇形，与 PC 端 useDiaryFiles 一致） */
export const DIARY_FILE_TABLE = 'main_diary'

/** 学生某条实习记录的日志期次列表：每项含 periodId / periodIndex / beginTime / endTime / diary（未提交为 null）。 */
export function getDiaryPeriods(relationId, tableName) {
  return request({ url: '/diary/periods', method: 'POST', data: { node: { relationId, tableName } } })
}

/** 保存草稿（submit=false）或提交日志（submit=true）；同一期只存一条，重复调用就地更新。返回日志 id，用于上传附件。 */
export function submitDiary(node) {
  return request({ url: '/diary/submit', method: 'POST', data: { node } })
}

/** 当前校内导师可批阅的项目与期次：{ internships: [{ internshipId, internshipName, periods: [] }] }。 */
export function getDiaryReviewOptions() {
  return request({ url: '/diary/review/options', method: 'POST', data: {} })
}

/** 指定项目期次下待批阅的学生日志（分页）：{ total, submittedCount, notSubmittedCount, pendingReviewCount, students }。 */
export function getDiaryReviewStudents(internshipId, periodId, page = 1, size = 20) {
  return request({ url: '/diary/review/students', method: 'POST', data: { node: { internshipId, periodId, page, size } } })
}

/** 实习项目全部期次定义（老师端期次选择器）。 */
export function getDiaryInternshipPeriods(internshipId) {
  return request({ url: '/diary/internship-periods', method: 'POST', data: { node: { internshipId } } })
}

/** 某期全部学生的日志状态（老师端）：[{ studentId, studentName, studentAccount, internshipPostName, titleName, diary }]。 */
export function getDiaryPeriodStudents(internshipId, periodId, userId) {
  return request({ url: '/diary/period-students', method: 'POST', data: { node: { internshipId, periodId, userId } } })
}

/** AI 批阅（Coze 工作流，耗时较长）：{ aiReviewStatus, aiReviewScore, aiReviewComment }，用于回填评分与意见。 */
export function aiReviewDiary(diaryId) {
  return request({ url: '/diary/ai-review', method: 'POST', data: { node: { diaryId } } })
}

// ---------- 通知（与 PC 端 StudentNoticeInbox / TeacherNoticePublish 同一套后端接口） ----------

/** 通知附件在 SysOssFile 中的关联表名 */
export const NOTICE_FILE_TABLE = 'MainNotice'

/** 当前老师可发通知的实习项目：[{ internshipId, internshipName }] */
export function getNoticeMyInternships() {
  return request({ url: '/notice/my-internships', method: 'POST', data: { node: {} } })
}

/** 老师在指定项目下绑定的学生：[{ studentId, studentName, studentAccount }] */
export function getNoticeBoundStudents(internshipId) {
  return request({ url: '/notice/bound-students', method: 'POST', data: { node: { internshipId } } })
}

/** 发布通知；studentIds 为空发给该项目下全部绑定学生。返回 { noticeId, receiverCount }。 */
export function publishNotice(node) {
  return request({ url: '/notice/publish', method: 'POST', data: { node } })
}

/** 老师已发通知（分页，含 receiverCount / readCount）。 */
export function getMyPublishedNotices(node) {
  return request({ url: '/notice/my-published', method: 'POST', data: { node }, raw: true })
}

/** 学生收件箱（分页，可按 internshipId / isRead 过滤）。 */
export function getMyInbox(node) {
  return request({ url: '/notice/my-inbox', method: 'POST', data: { node }, raw: true })
}

/** 标记已读：node 传 noticeId 或 noticeIds。 */
export function markNoticeRead(node) {
  return request({ url: '/notice/mark-read', method: 'POST', data: { node } })
}

/** 未读数：{ count } */
export function getUnreadNoticeCount() {
  return request({ url: '/notice/unread-count', method: 'POST', data: { node: {} } })
}

/** 通知详情（发布人或接收人可查）。 */
export function getNoticeDetail(noticeId) {
  return request({ url: '/notice/detail', method: 'POST', data: { node: { noticeId } } })
}

/** 软删通知（仅发布人）。 */
export function deleteNotice(noticeId) {
  return request({ url: '/notice/delete', method: 'POST', data: { node: { noticeId } } })
}

// ---------- 学生：选题 / 审核动作（与 PC 端 StuSelectTopic 同一套后端接口） ----------

/** 推进审核流程。node 为对象，接口要求序列化为字符串。 */
export function auditProcess(node) {
  return request({
    url: '/internshipProcess/auditProcess',
    method: 'POST',
    data: { node: JSON.stringify(node) }
  })
}

/** 学生最近一条「审核不通过」的选题记录。 */
export function getLatestRejectedTitleSelection(stuId) {
  return request({
    url: '/internshipProcess/getLatestRejectedTitleSelection',
    method: 'POST',
    data: { node: JSON.stringify({ stuId }) }
  })
}

/** 学生确认不通过原因后清理该候选记录。 */
export function acknowledgeRejectedTitleSelection(relationId, stuId) {
  return request({
    url: '/internshipProcess/acknowledgeRejectedTitleSelection',
    method: 'POST',
    data: { node: JSON.stringify({ relationId, stuId }) }
  })
}
