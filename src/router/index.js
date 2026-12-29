import { createRouter, createWebHashHistory } from 'vue-router'
import LoginView from '@/views/LoginView.vue'
import CheckinView from '@/views/CheckinView.vue'
import ProfileView from '@/views/ProfileView.vue'
import TeacherSignView from '@/views/TeacherSignView.vue'
import TeacherAuditView from '@/views/TeacherAuditView.vue'
import LeaveView from '@/views/LeaveView.vue'
import DiaryView from '@/views/DiaryView.vue'
import NoticeInboxView from '@/views/NoticeInboxView.vue'
import NoticePublishView from '@/views/NoticePublishView.vue'
import ApplyInternshipView from '@/views/ApplyInternshipView.vue'
import {
  clearManualLogout,
  extractCasCallbackState,
  hasManualLogout,
  redirectToCasLogin,
  setPendingCasError
} from '@/services/casAuth'
import { clearLoginState, getStoredStudent, isTeacherUser } from '@/services/storage'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/checkin' },
    { path: '/login', name: 'login', component: LoginView, meta: { guestOnly: true } },
    { path: '/checkin', name: 'checkin', component: CheckinView, meta: { requiresAuth: true } },
    { path: '/apply', name: 'apply', component: ApplyInternshipView, meta: { requiresAuth: true } },
    { path: '/leave', name: 'leave', component: LeaveView, meta: { requiresAuth: true } },
    { path: '/diary', name: 'diary', component: DiaryView, meta: { requiresAuth: true } },
    { path: '/teacher', name: 'teacher', component: TeacherSignView, meta: { requiresAuth: true } },
    { path: '/audit', name: 'audit', component: TeacherAuditView, meta: { requiresAuth: true } },
    { path: '/notice', name: 'notice', component: NoticePublishView, meta: { requiresAuth: true } },
    { path: '/inbox', name: 'inbox', component: NoticeInboxView, meta: { requiresAuth: true } },
    { path: '/profile', name: 'profile', component: ProfileView, meta: { requiresAuth: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ],
  scrollBehavior: () => ({ top: 0 })
})

let sessionVerified = false

/** 按登录身份分流：辅导员/指导老师进查看/审核/发通知页，学生进打卡/申请/请假/日志/收件箱页。 */
function roleRedirect(session, to) {
  // 会话已验证后的导航不再 probe，session 为空，需回退本地缓存判定
  const student = session?.student ?? getStoredStudent()
  if (!isTeacherUser(student)) {
    if (to.name === 'teacher' || to.name === 'audit' || to.name === 'notice') return { name: 'checkin', replace: true }
    return null
  }
  if (to.name === 'checkin' || to.name === 'apply' || to.name === 'leave' || to.name === 'diary' || to.name === 'inbox') return { name: 'teacher', replace: true }
  return null
}

export function markSessionUnverified() {
  sessionVerified = false
}

router.beforeEach(async to => {
  const { hasSsoSuccess, ssoError } = extractCasCallbackState(to.query)

  if (ssoError) {
    clearLoginState()
    sessionVerified = false
    setPendingCasError(ssoError)
    if (to.name !== 'login') return { name: 'login', replace: true }
    return true
  }

  if (hasSsoSuccess) {
    clearManualLogout()
    clearLoginState()
    const { probeSession } = await import('@/services/api')
    const session = await probeSession()
    if (session?.student?.id) {
      sessionVerified = true
      if (to.meta.guestOnly) return { name: isTeacher(session) ? 'teacher' : 'checkin', replace: true }
      return roleRedirect(session, to) ?? true
    }
    sessionVerified = false
    setPendingCasError('统一身份认证未生效，请重试或使用学号密码登录')
    return { name: 'login', replace: true }
  }

  let session = null
  let isLoggedIn = Boolean(getStoredStudent()?.id)
  if (to.meta.requiresAuth && (!isLoggedIn || !sessionVerified)) {
    // 每次页面冷启动以服务端 Shiro 会话为准：
    // 1) 若已在今日校园/PC 端认证或会话仍在，自动同步本地缓存直达打卡页；
    // 2) 若本地残留过期数据但服务端已失效，及时清理并走自动 CAS，避免进页面后再 401 踢出。
    // 动态引入避免与 api.js（内部反向依赖 router）形成静态循环依赖。
    const { probeSession } = await import('@/services/api')
    session = await probeSession()
    isLoggedIn = Boolean(session?.student?.id)
    if (isLoggedIn) {
      sessionVerified = true
    } else {
      clearLoginState()
      sessionVerified = false
    }
  }

  if (to.meta.requiresAuth && !isLoggedIn) {
    if (!hasManualLogout()) {
      redirectToCasLogin()
      return false
    }
    return { name: 'login' }
  }

  const bounce = roleRedirect(session, to)
  if (bounce) return bounce

  if (to.meta.guestOnly && isLoggedIn) return { name: isTeacher(session) ? 'teacher' : 'checkin' }
})

function isTeacher(session) {
  return isTeacherUser(session?.student ?? getStoredStudent())
}

export default router
