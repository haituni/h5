import { API_BASE_URL } from '@/config.js'

let isRedirectingToLogin = false
const COOKIE_KEY = 'api_cookies'
const TOKEN_KEY = 'api_token'

export function clearLoginState() {
  uni.removeStorageSync('student')
  uni.removeStorageSync('currentPost')
  uni.removeStorageSync('roles')
  uni.removeStorageSync(TOKEN_KEY)
  clearApiCookies()
}

function clearApiCookies() {
  uni.removeStorageSync(COOKIE_KEY)
}

function getApiCookies() {
  try {
    return uni.getStorageSync(COOKIE_KEY) || []
  } catch (e) {
    return []
  }
}

function setApiCookies(cookies) {
  if (!cookies || cookies.length === 0) return
  const map = new Map()
  getApiCookies().forEach(c => {
    const name = c.split('=')[0]
    if (name) map.set(name, c)
  })
  cookies.forEach(c => {
    const name = c.split('=')[0]
    if (name) map.set(name, c)
  })
  uni.setStorageSync(COOKIE_KEY, Array.from(map.values()))
}

function extractCookies(res) {
  const cookies = []
  if (res && Array.isArray(res.cookies)) {
    cookies.push(...res.cookies)
  }
  const setCookie = res?.header?.['Set-Cookie'] || res?.header?.['set-cookie']
  if (setCookie) {
    const parts = Array.isArray(setCookie)
      ? setCookie
      : String(setCookie).split(/,(?=\s*[^;,=\s]+=[^;,]*)/)
    parts.forEach(p => cookies.push(p.trim()))
  }
  return cookies.map(c => c.split(';')[0]).filter(Boolean)
}

function handleUnauthorized() {
  clearLoginState()
  if (isRedirectingToLogin) return

  isRedirectingToLogin = true
  uni.reLaunch({
    url: '/pages/login/login',
    complete: () => {
      isRedirectingToLogin = false
    }
  })
}

function normalizeListData(data) {
  if (data == null) return data
  if (Array.isArray(data.content)) return data.content
  if (Array.isArray(data.records)) return data.records
  return data
}

function request(options) {
  const header = {
    'Content-Type': 'application/json',
    ...(options.header || {})
  }
  const token = uni.getStorageSync(TOKEN_KEY)
  if (token && options.requiresAuth !== false && !header['X-Token']) {
    header['X-Token'] = token
  }

  // #ifdef MP-WEIXIN
  const cookies = getApiCookies()
  if (cookies.length && !header.Cookie && !header.cookie) {
    header.Cookie = cookies.join('; ')
  }
  // #endif

  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE_URL}${options.url}`,
      method: options.method || 'GET',
      data: options.data,
      header,
      withCredentials: true,
      success: res => {
        // #ifdef MP-WEIXIN
        const newCookies = extractCookies(res)
        if (newCookies.length) setApiCookies(newCookies)
        // #endif

        const { statusCode, data } = res
        const isUnauthorized = data?.status === 4007

        if (options.requiresAuth !== false && isUnauthorized) {
          handleUnauthorized()
          reject(new Error(data?.message || '登录已失效，请重新登录'))
          return
        }

        if (statusCode >= 200 && statusCode < 300 && (options.acceptAny2xx || (data && data.status === 200))) {
          resolve(normalizeListData(data?.data))
          return
        }

        reject(new Error((data && data.message) || '请求失败'))
      },
      fail: error => {
        reject(new Error(error?.errMsg || '网络异常，请稍后重试'))
      }
    })
  })
}

export async function login(account, password) {
  const token = await request({
    url: '/sign/login',
    method: 'POST',
    data: { account: String(account).trim(), password: String(password).trim(), rememberMe: false },
    requiresAuth: false
  })
  if (token != null && token !== '') uni.setStorageSync(TOKEN_KEY, token)

  const info = await request({ url: '/sign/info' })
  const userInfo = info?.userInfo || {}
  if (!userInfo.id) throw new Error('验证失败，请重新登录')

  const student = {
    ...userInfo,
    studentNo: userInfo.account || '',
    name: userInfo.name || userInfo.nickName || ''
  }
  const roles = Array.isArray(info?.roles) ? info.roles : []

  uni.setStorageSync('student', student)
  uni.setStorageSync('roles', roles)
  return { student, roles, menuList: info?.menuList || [] }
}

export function logout() {
  return request({ url: '/sign/logout', method: 'POST', acceptAny2xx: true }).finally(() => {
    clearLoginState()
  })
}

export function getStudentPosts(studentId) {
  return request({
    url: '/common/getSomeRecords/ViewVerifyProcessRelStuInternshipPostMerge',
    method: 'POST',
    data: {
      studentId: String(studentId),
      sort: 'id',
      order: 'DESC',
      page: 1,
      size: 100
    }
  })
}

export function getSignProcess(internshipId) {
  return request({
    url: '/common/getSomeRecords/ViewRelProcessInternship',
    method: 'POST',
    data: {
      internshipId,
      processTypeCode: 'STUDENT_SIGN',
      sort: 'id',
      order: 'DESC',
      page: 1,
      size: 1
    }
  })
}

export function getSignRecords(studentId, stuInternshipId) {
  return request({
    url: '/common/getSomeRecords/ViewVerifyMainSignMerge',
    method: 'POST',
    data: {
      studentId,
      stuInternshipId,
      sort: 'id',
      order: 'DESC',
      page: 1,
      size: 500
    }
  })
}

export function saveMainSign(record) {
  return request({
    url: '/common/saveOneRecord?tblName=MainSign',
    method: 'PUT',
    data: record
  })
}

export function uploadSignPhoto(filePath, signId) {
  const header = {}
  const token = uni.getStorageSync(TOKEN_KEY)
  if (token) header['X-Token'] = token
  const cookies = getApiCookies()
  if (cookies.length) header.Cookie = cookies.join('; ')
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: `${API_BASE_URL}/common/minio/upload`,
      filePath,
      name: 'files',
      formData: { relationIds: String(signId), tableName: 'MainSign' },
      header,
      success: res => {
        let data
        try { data = JSON.parse(res.data) } catch (e) { data = res.data }
        if (res.statusCode >= 200 && res.statusCode < 300 && data?.status === 200) {
          resolve(data)
        } else {
          reject(new Error(data?.message || '照片上传失败'))
        }
      },
      fail: error => reject(new Error(error?.errMsg || '照片上传失败'))
    })
  })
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

export function submitSignAudit(signId, internshipId) {
  const node = { signId: Number(signId) }
  if (internshipId != null && internshipId !== '') node.internshipId = Number(internshipId)
  return request({
    url: '/main-sign/submit-audit',
    method: 'POST',
    data: { node }
  })
}
