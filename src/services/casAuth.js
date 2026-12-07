import { getCasEntryUrl } from './api'

const MANUAL_LOGOUT_KEY = 'h5_cas_manual_logout'
const PENDING_ERROR_KEY = 'h5_cas_pending_error'

function readSessionFlag(key) {
  try {
    return sessionStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function writeSessionFlag(key, value) {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // 隐私模式或受限 WebView 下忽略存储异常，不影响主认证跳转
  }
}

function removeSessionFlag(key) {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // 同上
  }
}

// 移动端与今日校园内置 WebView 常拦截 window.open 弹窗，改用同窗口顶层重定向进入 CAS。
export function redirectToCasLogin(loc = window.location, entryUrl = getCasEntryUrl()) {
  loc.replace(entryUrl)
}

/**
 * 提取并清理后端 CAS 回调携带的 sso / ssoError 参数。
 * 兼容标准 query（/checkin/?sso=1）与 hash query（#/login?ssoError=...）。
 */
export function extractCasCallbackState(routeQuery = {}, loc = window.location, hist = window.history) {
  const searchParams = new URLSearchParams(loc?.search || '')
  const hasSsoSuccess = searchParams.get('sso') === '1' || routeQuery?.sso === '1'
  const rawError = searchParams.get('ssoError') || (routeQuery?.ssoError ? String(routeQuery.ssoError) : '')

  if (searchParams.has('sso') || searchParams.has('ssoError')) {
    searchParams.delete('sso')
    searchParams.delete('ssoError')
    const remaining = searchParams.toString()
    const cleanUrl = `${loc.pathname || '/'}${remaining ? `?${remaining}` : ''}${loc.hash || ''}`
    if (typeof hist?.replaceState === 'function') {
      hist.replaceState(null, '', cleanUrl)
    }
  }

  return {
    hasSsoSuccess,
    ssoError: rawError
  }
}

export function markManualLogout() {
  writeSessionFlag(MANUAL_LOGOUT_KEY, '1')
}

export function clearManualLogout() {
  removeSessionFlag(MANUAL_LOGOUT_KEY)
}

export function hasManualLogout() {
  return readSessionFlag(MANUAL_LOGOUT_KEY) === '1'
}

export function setPendingCasError(message) {
  if (message) writeSessionFlag(PENDING_ERROR_KEY, String(message))
}

export function consumePendingCasError() {
  const message = readSessionFlag(PENDING_ERROR_KEY)
  if (message) removeSessionFlag(PENDING_ERROR_KEY)
  return message
}
