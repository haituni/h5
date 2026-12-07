<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content profile-page">
      <section class="profile-heading">
        <h1>个人信息</h1>
      </section>

      <div class="profile-layout">
        <section class="profile-summary surface">
          <div class="profile-avatar">{{ nameText }}</div>
          <h2>{{ student.name || '学生' }}</h2>
          <p>{{ student.studentNo || '-' }}</p>
        </section>

        <section class="profile-details surface">
          <header>
            <div>
              <h2>基本资料</h2>
            </div>
            <BadgeCheck :size="22" />
          </header>

          <dl>
            <div>
              <dt><UserRound :size="17" />姓名</dt>
              <dd>{{ student.name || '学生' }}</dd>
            </div>
            <div>
              <dt><IdCard :size="17" />学号</dt>
              <dd>{{ student.studentNo || '-' }}</dd>
            </div>
          </dl>

          <div class="logout-row">
            <button class="button button--danger" type="button" :disabled="loggingOut" @click="handleLogout">
              <LoadingSpinner v-if="loggingOut" :size="17" />
              <LogOut v-else :size="17" />
              {{ loggingOut ? '正在退出' : '退出登录' }}
            </button>
          </div>
        </section>
      </div>
    </main>

    <MobileNav />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { BadgeCheck, IdCard, LogOut, UserRound } from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import { markSessionUnverified } from '@/router'
import { logout } from '@/services/api'
import { markManualLogout } from '@/services/casAuth'
import { useNotifier } from '@/services/notifier'
import { clearLoginState, getStoredStudent } from '@/services/storage'

const router = useRouter()
const { showToast } = useNotifier()
const student = ref(getStoredStudent() || {})
const loggingOut = ref(false)
const nameText = computed(() => (student.value.name || '学').slice(0, 1))

async function handleLogout() {
  loggingOut.value = true
  try {
    await logout()
  } catch (error) {
    clearLoginState()
    console.error('退出登录失败', error)
  } finally {
    markManualLogout()
    markSessionUnverified()
    loggingOut.value = false
    showToast('已退出登录', 'success')
    await router.replace({ name: 'login' })
  }
}
</script>

<style scoped>
.profile-page { max-width: 1000px; }

.profile-heading h1 {
  font-size: 28px;
}

.profile-layout {
  display: grid;
  margin-top: 24px;
  align-items: start;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 18px;
}

.profile-summary {
  display: flex;
  min-height: 286px;
  padding: 34px 24px;
  align-items: center;
  flex-direction: column;
  text-align: center;
}

.profile-avatar {
  display: grid;
  width: 88px;
  height: 88px;
  place-items: center;
  border: 6px solid #eef5ff;
  border-radius: 50%;
  background: #dbeaff;
  color: var(--primary);
  font-size: 34px;
  font-weight: 720;
}

.profile-summary h2 { margin-top: 18px; font-size: 20px; }
.profile-summary p { margin-top: 6px; color: var(--muted); font-size: 13px; }
.profile-details { padding: 26px; }

.profile-details header {
  display: flex;
  padding-bottom: 22px;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
}

.profile-details header h2 { font-size: 17px; }
.profile-details header > svg { color: var(--success); }

.profile-details dl { margin: 0; }

.profile-details dl > div {
  display: grid;
  min-height: 62px;
  align-items: center;
  grid-template-columns: 140px 1fr;
  border-bottom: 1px solid var(--line);
}

.profile-details dt {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--muted);
  font-size: 13px;
}

.profile-details dd { margin: 0; color: #2d3a4e; font-size: 14px; font-weight: 620; overflow-wrap: anywhere; }

.logout-row {
  display: flex;
  margin-top: 32px;
  padding-top: 22px;
  align-items: center;
  justify-content: flex-end;
  border-top: 1px solid var(--line);
}

.logout-row .button { flex: 0 0 auto; }

@media (max-width: 760px) {
  .profile-layout { grid-template-columns: 1fr; }
  .profile-summary { min-height: 0; }
}

@media (max-width: 480px) {
  .profile-heading h1 { font-size: 24px; }
  .profile-details { padding: 20px 16px; }
  .profile-details dl > div { grid-template-columns: 100px 1fr; }
  .logout-row .button { width: 100%; }
}
</style>
