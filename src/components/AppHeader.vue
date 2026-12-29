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
        <template v-if="isTeacher">
          <RouterLink to="/teacher">
            <Users :size="18" />
            <span>查看</span>
          </RouterLink>
          <RouterLink to="/audit">
            <ClipboardCheck :size="18" />
            <span>审核</span>
          </RouterLink>
          <RouterLink to="/notice">
            <Bell :size="18" />
            <span>发通知</span>
          </RouterLink>
        </template>
        <template v-else>
          <RouterLink to="/checkin">
            <Clock3 :size="18" />
            <span>实训打卡</span>
          </RouterLink>
          <RouterLink to="/apply">
            <FileText :size="18" />
            <span>申请实习</span>
          </RouterLink>
          <RouterLink to="/leave">
            <CalendarClock :size="18" />
            <span>请假</span>
          </RouterLink>
          <RouterLink to="/diary">
            <NotebookPen :size="18" />
            <span>实习日志</span>
          </RouterLink>
        </template>
        <RouterLink to="/profile">
          <UserRound :size="18" />
          <span>个人信息</span>
        </RouterLink>
      </nav>

      <!-- 学生：通知铃铛（未读角标），老师走底部导航「通知」 -->
      <RouterLink v-if="student && !isTeacher" to="/inbox" class="header-bell" aria-label="通知">
        <Bell :size="22" />
        <span v-if="unreadNoticeCount > 0" class="header-bell__badge">{{ unreadNoticeCount > 99 ? '99+' : unreadNoticeCount }}</span>
      </RouterLink>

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
import { computed, onMounted } from 'vue'
import { Bell, CalendarClock, Clock3, ClipboardCheck, FileText, NotebookPen, UserRound, Users } from '@lucide/vue'
import { refreshUnreadNoticeCount, unreadNoticeCount } from '@/services/noticeBadge'
import { getStoredStudent, isTeacherUser } from '@/services/storage'

const props = defineProps({
  student: {
    type: Object,
    default: null
  }
})

const firstCharacter = computed(() => (props.student?.name || '学').slice(0, 1))
const isTeacher = computed(() => isTeacherUser(props.student || getStoredStudent()))

// 顶栏随页面挂载，进入每个页面时同步一次未读数
onMounted(() => {
  if (props.student?.id && !isTeacher.value) refreshUnreadNoticeCount()
})
</script>

<style scoped>
.header-bell {
  position: relative;
  display: inline-flex;
  width: 38px;
  height: 38px;
  margin-left: auto;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}
.header-bell__badge {
  position: absolute;
  top: -2px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border: 2px solid #1769e0;
  border-radius: 999px;
  background: #e5484d;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 14px;
  text-align: center;
}
.header-bell + .header-user { margin-left: 9px; }
</style>
