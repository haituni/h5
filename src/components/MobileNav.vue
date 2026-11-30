<template>
  <nav class="mobile-nav" aria-label="移动端主导航">
    <RouterLink to="/checkin">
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
import { Clock3, UserRound } from '@lucide/vue'
</script>
