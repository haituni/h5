<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content audit-page">
      <section class="overview surface">
        <div>
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>实习审核</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
        <div class="overview__role" :class="`overview__role--${roleClass}`">
          <span>当前身份</span>
          <strong>{{ roleLabel }}</strong>
        </div>
      </section>

      <!-- 只有一种审核时不出页签条，直接展示面板 -->
      <div v-if="TABS.length > 1" class="sub-tabs">
        <button
          v-for="item in TABS"
          :key="item.key"
          type="button"
          :class="{ active: tab === item.key }"
          @click="tab = item.key"
        >{{ item.label }}</button>
      </div>

      <LeaveAuditPanel v-if="tab === 'leave'" :student="student" />
      <DiaryReviewPanel v-else-if="tab === 'diary'" :student="student" />
    </main>

    <MobileNav />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import DiaryReviewPanel from '@/components/diary/DiaryReviewPanel.vue'
import LeaveAuditPanel from '@/components/leave/LeaveAuditPanel.vue'
import MobileNav from '@/components/MobileNav.vue'
import { getStoredStudent, isCounselorUser, isSchoolTeacherUser } from '@/services/storage'

/** 审核类型页签；后续新增审核类功能直接往里加并挂对应面板 */
const TABS = [
  { key: 'leave', label: '请假审核' },
  { key: 'diary', label: '日志批阅' }
]

const student = ref(getStoredStudent() || {})
const tab = ref('leave')

const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})

// 审核范围由后端按「审核人」解析，这里只展示身份类别
const roleLabel = computed(() => {
  if (isCounselorUser(student.value)) return '辅导员'
  return isSchoolTeacherUser(student.value) ? '指导老师' : '老师'
})
const roleClass = computed(() => (isCounselorUser(student.value) ? 'counselor' : 'teacher'))
</script>

<style scoped>
.overview {
  display: flex;
  min-height: 130px;
  padding: 24px 28px;
  align-items: center;
  justify-content: space-between;
}
.overview__eyebrow { color: var(--primary); font-size: 13px; font-weight: 650; }
.overview h1 { margin-top: 7px; font-size: 24px; }
.overview__student { margin-top: 8px; color: var(--muted); font-size: 14px; }

.overview__role {
  display: flex;
  min-width: 132px;
  padding: 14px 16px;
  flex-direction: column;
  border: 1px solid #bfe1d5;
  border-radius: 7px;
  background: #eefaf6;
  color: #0e7252;
}
.overview__role--counselor { border-color: #c9d8f5; background: #eef4ff; color: #1d54b0; }
.overview__role span { font-size: 12px; font-weight: 650; }
.overview__role strong { margin-top: 4px; font-size: 15px; }

.sub-tabs {
  position: sticky;
  top: 68px;
  z-index: 20;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  padding: 3px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(6px);
  box-shadow: 0 2px 10px rgba(15, 52, 106, 0.1);
}
.sub-tabs button { min-height: 40px; border: 0; border-radius: 7px; background: transparent; color: #66758a; cursor: pointer; font-size: 14px; }
.sub-tabs button.active { background: var(--primary); color: #fff; font-weight: 650; }

@media (max-width: 560px) {
  .overview { padding: 16px; }
  .overview h1 { font-size: 21px; }
  .overview__role { min-width: 0; }
}
</style>
