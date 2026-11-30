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

router.beforeEach(to => {
  const isLoggedIn = Boolean(getStoredStudent()?.id)
  if (to.meta.requiresAuth && !isLoggedIn) return { name: 'login' }
  if (to.meta.guestOnly && isLoggedIn) return { name: 'checkin' }
})

export default router
