<template>
  <main class="login-page">
    <section class="login-brand" aria-label="学校实训系统">
      <div class="login-brand__content">
        <span class="login-brand__mark">实</span>
        <h1>学校实训系统</h1>
        <p class="login-brand__role">学生端</p>
      </div>
    </section>

    <section class="login-panel">
      <div class="login-form-wrap">
        <div class="mobile-brand">
          <span class="mobile-brand__mark">实</span>
          <div>
            <strong>学校实训系统</strong>
            <small>学生端</small>
          </div>
        </div>

        <div class="login-heading">
          <h2>学生登录</h2>
        </div>

        <button
          class="button button--primary button--block cas-submit"
          type="button"
          :disabled="casLoading"
          @click="handleCasLogin"
        >
          <LoadingSpinner v-if="casLoading" />
          <ShieldCheck v-else :size="18" />
          {{ casStatus || '统一身份认证登录' }}
        </button>

        <div class="login-divider"><span>或使用学号密码登录</span></div>

        <form class="login-form" @submit.prevent="handleLogin">
          <label class="field">
            <span>学号</span>
            <div class="field__control">
              <UserRound :size="19" />
              <input
                v-model="studentNo"
                type="text"
                inputmode="text"
                autocomplete="username"
                maxlength="30"
                placeholder="请输入学号"
                @input="sanitizeStudentNo"
              />
            </div>
          </label>

          <label class="field">
            <span>密码</span>
            <div class="field__control">
              <LockKeyhole :size="19" />
              <input
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                maxlength="30"
                placeholder="请输入密码"
                @input="sanitizePassword"
              />
              <button
                class="password-toggle"
                type="button"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" :size="19" />
                <Eye v-else :size="19" />
              </button>
            </div>
          </label>

          <button class="button button--primary button--block login-submit" type="submit" :disabled="loading">
            <LoadingSpinner v-if="loading" />
            <LogIn v-else :size="18" />
            {{ loading ? '正在登录' : '登录' }}
          </button>
        </form>
      </div>
    </section>
  </main>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Eye,
  EyeOff,
  LockKeyhole,
  LogIn,
  ShieldCheck,
  UserRound
} from '@lucide/vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import { login, probeSession } from '@/services/api'
import { clearManualLogout, consumePendingCasError, redirectToCasLogin } from '@/services/casAuth'
import { isTeacherUser } from '@/services/storage'
import { useNotifier } from '@/services/notifier'

const router = useRouter()
const { showToast } = useNotifier()
const studentNo = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const casLoading = ref(false)
const casStatus = ref('')

function resetCasLoading() {
  casLoading.value = false
  casStatus.value = ''
}

onMounted(() => {
  window.addEventListener('pageshow', resetCasLoading)
  const casError = consumePendingCasError()
  if (casError) {
    showToast(casError, 'error')
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('pageshow', resetCasLoading)
})

// 统一身份认证登录：优先复用已有服务端会话；无会话则同窗口跳转学校 CAS 链路，
// 认证完成后服务端回调至 /checkin/?sso=1，由路由守卫同步会话直达打卡页。
async function handleCasLogin() {
  if (casLoading.value) return
  casLoading.value = true
  clearManualLogout()
  try {
    casStatus.value = '检测登录状态…'
    const session = await probeSession()
    if (session?.student?.id) {
      resetCasLoading()
      showToast('登录成功', 'success')
      await router.replace({ name: isTeacherUser() ? 'teacher' : 'checkin' })
      return
    }
    casStatus.value = '正在前往统一认证…'
    redirectToCasLogin()
  } catch (error) {
    showToast(error?.message || '统一认证登录失败', 'error')
    resetCasLoading()
  }
}

function sanitizeStudentNo() {
  studentNo.value = String(studentNo.value).replace(/[^A-Za-z0-9_]/g, '').slice(0, 30)
}

function sanitizePassword() {
  password.value = String(password.value).replace(/[\u4e00-\u9fa5]/g, '').replace(/\s/g, '').slice(0, 30)
}

async function handleLogin() {
  const account = studentNo.value.trim()
  const credential = password.value.trim()
  if (!account || !credential) {
    showToast('请输入账号和密码', 'error')
    return
  }

  loading.value = true
  try {
    const data = await login(account, credential)
    if (!data?.student) throw new Error('登录返回数据不完整')
    clearManualLogout()
    await router.replace({ name: isTeacherUser() ? 'teacher' : 'checkin' })
  } catch (error) {
    showToast(error.message || '登录失败', 'error')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page {
  display: grid;
  min-height: 100vh;
  grid-template-columns: minmax(420px, 1.05fr) minmax(440px, 0.95fr);
  background: #fff;
}

.login-brand {
  position: relative;
  display: flex;
  min-height: 100vh;
  padding: 64px clamp(44px, 7vw, 112px);
  align-items: center;
  overflow: hidden;
  background: #1769e0;
  color: #fff;
}

.login-brand::before {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.075) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.075) 1px, transparent 1px);
  background-size: 46px 46px;
  content: "";
  mask-image: linear-gradient(to bottom, black, transparent 92%);
}

.login-brand__content {
  position: relative;
  z-index: 1;
  max-width: 580px;
}

.login-brand__mark {
  display: grid;
  width: 72px;
  height: 72px;
  margin-bottom: 28px;
  place-items: center;
  border: 3px solid #fff;
  border-radius: 8px;
  font-size: 37px;
  font-weight: 750;
}

.login-brand h1 {
  font-size: clamp(38px, 4.2vw, 60px);
  line-height: 1.12;
}

.login-brand__role { margin-top: 16px; color: rgba(255, 255, 255, 0.78); font-size: 16px; }

.login-panel {
  display: grid;
  min-height: 100vh;
  padding: 52px clamp(36px, 7vw, 104px);
  place-items: center;
}

.login-form-wrap {
  width: min(420px, 100%);
}

.mobile-brand {
  display: none;
}

.login-heading h2 {
  font-size: 30px;
}

.cas-submit {
  height: 50px;
  margin-top: 26px;
  font-size: 15px;
}

.login-divider {
  display: flex;
  margin-top: 20px;
  align-items: center;
  gap: 12px;
  color: #9aa6b7;
  font-size: 12px;
}

.login-divider::before,
.login-divider::after {
  content: "";
  height: 1px;
  flex: 1;
  background: #e3e8ef;
}

.login-form {
  margin-top: 22px;
}

.field {
  display: block;
  margin-top: 22px;
}

.field > span {
  display: block;
  margin-bottom: 9px;
  color: #344056;
  font-size: 14px;
  font-weight: 620;
}

.field__control {
  display: flex;
  height: 52px;
  padding: 0 15px;
  align-items: center;
  border: 1px solid #cfd7e3;
  border-radius: 7px;
  gap: 11px;
  color: #8190a5;
  transition: border-color 0.18s, box-shadow 0.18s;
}

.field__control:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(23, 105, 224, 0.12);
}

.field__control input {
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-size: 15px;
}

.field__control input::placeholder {
  color: #9aa6b7;
}

.password-toggle {
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  place-items: center;
  background: transparent;
  color: #7b899d;
  cursor: pointer;
}

.login-submit {
  height: 50px;
  margin-top: 32px;
  font-size: 15px;
}

@media (max-width: 860px) {
  .login-page {
    display: block;
    min-height: 100vh;
    background: linear-gradient(180deg, #1769e0 0, #1769e0 198px, #fff 198px);
  }

  .login-brand { display: none; }

  .login-panel {
    display: block;
    min-height: 100vh;
    padding: 48px 24px 40px;
  }

  .login-form-wrap {
    width: min(440px, 100%);
    margin: 0 auto;
    padding: 28px 24px 32px;
    border: 1px solid #e3e8ef;
    border-radius: 8px;
    background: #fff;
    box-shadow: 0 14px 40px rgba(20, 53, 99, 0.15);
  }

  .mobile-brand {
    display: flex;
    margin-bottom: 46px;
    align-items: center;
    color: #fff;
  }

  .mobile-brand__mark {
    display: grid;
    width: 52px;
    height: 52px;
    margin-right: 13px;
    place-items: center;
    border: 2px solid #fff;
    border-radius: 8px;
    background: var(--primary);
    font-size: 27px;
    font-weight: 750;
  }

  .mobile-brand div {
    display: flex;
    flex-direction: column;
  }

  .mobile-brand strong { font-size: 19px; }
  .mobile-brand small { margin-top: 3px; color: #d8e8ff; font-size: 12px; }
}

@media (max-width: 420px) {
  .login-panel { padding: 32px 12px 24px; }
  .login-form-wrap { padding: 24px 18px 28px; }
  .mobile-brand { margin-bottom: 42px; }
  .login-heading h2 { font-size: 26px; }
}
</style>
