<template>
  <nav class="mobile-nav" aria-label="移动端主导航">
    <template v-if="isTeacher">
      <RouterLink to="/teacher">
        <Users :size="22" />
        <span>查看</span>
      </RouterLink>
      <RouterLink to="/audit">
        <ClipboardCheck :size="22" />
        <span>审核</span>
      </RouterLink>
      <RouterLink to="/notice">
        <Bell :size="22" />
        <span>通知</span>
      </RouterLink>
    </template>
    <template v-else>
      <RouterLink to="/checkin">
        <Clock3 :size="22" />
        <span>打卡</span>
      </RouterLink>
      <RouterLink to="/apply">
        <FileText :size="22" />
        <span>申请</span>
      </RouterLink>
      <RouterLink to="/leave">
        <CalendarClock :size="22" />
        <span>请假</span>
      </RouterLink>
      <RouterLink to="/diary">
        <NotebookPen :size="22" />
        <span>日志</span>
      </RouterLink>
    </template>
    <RouterLink to="/profile">
      <UserRound :size="22" />
      <span>个人</span>
    </RouterLink>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { Bell, CalendarClock, Clock3, ClipboardCheck, FileText, NotebookPen, UserRound, Users } from '@lucide/vue'
import { getStoredStudent, isTeacherUser } from '@/services/storage'

const isTeacher = computed(() => isTeacherUser() && Boolean(getStoredStudent()?.id))
</script>
