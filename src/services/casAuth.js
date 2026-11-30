import { getCasEntryUrl, probeSession } from './api'

// 注意：features 不要带 noopener——带了它 window.open 会返回 null，
// 而我们需要这个引用来感知弹窗是否被用户提前关闭。
const CAS_POPUP_FEATURES = 'width=440,height=700,top=80,left=80'

// 打开统一认证弹窗。浏览器可能拦截无用户手势的弹窗，返回 null 表示被拦截。
export function openCasLoginPopup() {
  const popup = window.open(getCasEntryUrl(), 'casLogin', CAS_POPUP_FEATURES)
  return popup && !popup.closed ? popup : null
}

/**
 * 轮询主窗口的服务端会话：弹窗里完成学校统一认证后，
 * 同域 Cookie 立即对主窗口生效，主窗口探活成功即认为登录完成。
 * 返回：登录成功 → 会话数据；用户关闭弹窗或超时 → null。
 */
export function watchCasPopup(popup, { intervalMs = 1500, timeoutMs = 120000 } = {}) {
  return new Promise(resolve => {
    const startedAt = Date.now()
    const timer = setInterval(async () => {
      const session = await probeSession()
      if (session?.student?.id) {
        clearInterval(timer)
        if (popup && !popup.closed) popup.close()
        resolve(session)
        return
      }
      const timedOut = Date.now() - startedAt > timeoutMs
      if (timedOut || (popup && popup.closed)) {
        clearInterval(timer)
        resolve(null)
      }
    }, intervalMs)
  })
}
