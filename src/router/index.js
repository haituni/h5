import { createRouter, createWebHashHistory } from 'vue-router'
import LoginView from '@/views/LoginView.vue'
import CheckinView from '@/views/CheckinView.vue'
import ProfileView from '@/views/ProfileView.vue'
import { getStoredStudent } from '@/services/storage'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/checkin' },
    { path: '/login', name: 'login', component: LoginView, meta: { guestOnly: true } },
    { path: '/checkin', name: 'checkin', component: CheckinView, meta: { requiresAuth: true } },
    { path: '/profile', name: 'profile', component: ProfileView, meta: { requiresAuth: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ],
  scrollBehavior: () => ({ top: 0 })
})

router.beforeEach(async to => {
  let isLoggedIn = Boolean(getStoredStudent()?.id)
  if (to.meta.requiresAuth && !isLoggedIn) {
    // 以服务器为准：localStorage 可能丢失而服务端会话仍在
    // （学校统一认证登录过、PC 端登录后换端打开等场景）。
    // 动态引入避免与 api.js（其内部反向依赖 router）形成静态循环依赖。
    const { probeSession } = await import('@/services/api')
    const session = await probeSession()
    isLoggedIn = Boolean(session?.student?.id)
  }
  if (to.meta.requiresAuth && !isLoggedIn) return { name: 'login' }
  if (to.meta.guestOnly && isLoggedIn) return { name: 'checkin' }
})

export default router
