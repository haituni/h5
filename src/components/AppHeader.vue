<template>
  <header class="app-header">
    <div class="app-header__inner">
      <RouterLink class="brand" to="/checkin" aria-label="学校实训系统首页">
        <span class="brand__mark">实</span>
        <span class="brand__copy">
          <strong>学校实训系统</strong>
        </span>
      </RouterLink>

      <nav class="desktop-nav" aria-label="主导航">
        <RouterLink to="/checkin">
          <Clock3 :size="18" />
          <span>实训打卡</span>
        </RouterLink>
        <RouterLink to="/profile">
          <UserRound :size="18" />
          <span>个人信息</span>
        </RouterLink>
      </nav>

      <div v-if="student" class="header-user">
        <span class="header-user__avatar">{{ firstCharacter }}</span>
        <span class="header-user__text">
          <strong>{{ student.name || '学生' }}</strong>
          <small>{{ student.studentNo || '-' }}</small>
        </span>
      </div>
    </div>
  </header>
</template>

<script setup>
import { computed } from 'vue'
import { Clock3, UserRound } from '@lucide/vue'

const props = defineProps({
  student: {
    type: Object,
    default: null
  }
})

const firstCharacter = computed(() => (props.student?.name || '学').slice(0, 1))
</script>
