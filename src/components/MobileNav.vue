<template>
  <nav class="mobile-nav" aria-label="移动端主导航">
    <RouterLink v-if="isTeacher" to="/teacher">
      <Users :size="22" />
      <span>查看</span>
    </RouterLink>
    <RouterLink v-else to="/checkin">
      <Clock3 :size="22" />
      <span>打卡</span>
    </RouterLink>
    <RouterLink to="/profile">
      <UserRound :size="22" />
      <span>个人</span>
    </RouterLink>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { Clock3, UserRound, Users } from '@lucide/vue'
import { getStoredStudent, isTeacherUser } from '@/services/storage'

const isTeacher = computed(() => isTeacherUser() && Boolean(getStoredStudent()?.id))
</script>
