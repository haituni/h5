<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content inbox-page">
      <section class="overview surface">
        <div class="overview__main">
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>通知</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
        <button
          v-if="unreadInList > 1"
          class="button button--secondary button--small"
          type="button"
          :disabled="marking"
          @click="markAllRead"
        >
          <LoadingSpinner v-if="marking" :size="14" />
          <CheckCheck v-else :size="14" />
          全部已读
        </button>
      </section>

      <div class="sub-tabs">
        <button type="button" :class="{ active: tab === 'all' }" @click="tab = 'all'">
          全部<span class="sub-tabs__badge">{{ total }}</span>
        </button>
        <button type="button" :class="{ active: tab === 'unread' }" @click="tab = 'unread'">
          未读<span class="sub-tabs__badge">{{ unreadNoticeCount }}</span>
        </button>
      </div>

      <section class="surface list">
        <div class="list-head">
          <h2>{{ tab === 'unread' ? '未读通知' : '全部通知' }}</h2>
          <button class="button button--secondary button--small" type="button" :disabled="loading" @click="refresh">
            <LoadingSpinner v-if="loading" :size="14" />
            <RefreshCw v-else :size="14" />
            刷新
          </button>
        </div>
        <div v-if="loading && !items.length" class="loading-panel loading-panel--short">
          <LoadingSpinner :size="24" />
          <span>正在加载通知</span>
        </div>
        <div v-else-if="loadFailed" class="list-empty">
          <p>通知加载失败</p>
          <button class="button button--secondary button--small" type="button" @click="refresh">重试</button>
        </div>
        <div v-else-if="!items.length" class="list-empty">
          <Bell :size="28" />
          <p>{{ tab === 'unread' ? '没有未读通知' : '还没有收到通知' }}</p>
        </div>
        <template v-else>
          <div class="notice-list">
            <article
              v-for="item in items"
              :key="item.noticeId ?? item.id"
              class="notice"
              :class="{ 'notice--unread': !isRead(item) }"
              @click="openNotice(item)"
            >
              <div class="notice__main">
                <span v-if="!isRead(item)" class="notice__dot" aria-label="未读" />
                <strong>{{ item.title }}</strong>
                <ChevronRight :size="16" class="notice__chevron" />
              </div>
              <p class="notice__meta">{{ item.publisherName || '老师' }}<template v-if="item.internshipName"> · {{ item.internshipName }}</template> · {{ formatDateTime(item.publishTime) }}</p>
              <p class="notice__excerpt">{{ item.content }}</p>
            </article>
          </div>
          <button v-if="items.length < total" class="button button--secondary button--block load-more" type="button" :disabled="loading" @click="load(false)">
            <LoadingSpinner v-if="loading" :size="14" />
            加载更多（已显示 {{ items.length }} / {{ total }}）
          </button>
        </template>
      </section>
    </main>

    <!-- 通知详情 -->
    <div v-if="detail" class="dialog-backdrop" @click.self="closeDetail">
      <div class="dialog surface">
        <h2 class="dialog__title">{{ detail.title }}</h2>
        <p class="dialog__meta">{{ detail.publisherName || '老师' }}<template v-if="detail.internshipName"> · {{ detail.internshipName }}</template> · {{ formatDateTime(detail.publishTime) }}</p>
        <div class="content-box">{{ detail.content }}</div>
        <OssFileList :files="files" :loading="filesLoading" class="dialog__files" />
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="closeDetail">关闭</button>
        </div>
      </div>
    </div>

    <MobileNav />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { Bell, CheckCheck, ChevronRight, RefreshCw } from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import OssFileList from '@/components/OssFileList.vue'
import {
  NOTICE_FILE_TABLE,
  getMyInbox,
  getNoticeDetail,
  markNoticeRead
} from '@/services/api'
import { useNotifier } from '@/services/notifier'
import { decreaseUnreadNoticeCount, refreshUnreadNoticeCount, unreadNoticeCount } from '@/services/noticeBadge'
import { useOssFiles } from '@/services/ossFiles'
import { normalizeList } from '@/services/relations'
import { getStoredStudent } from '@/services/storage'
import { formatDateTime } from '@/services/verify'

const { showToast } = useNotifier()

const SIZE = 20

const student = ref(getStoredStudent() || {})
const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})

const tab = ref('all') // all / unread
const items = ref([])
const page = ref(1)
const total = ref(0)
const loading = ref(false)
const loadFailed = ref(false)
const marking = ref(false)
const detail = ref(null)

const { existingFiles: files, loadFiles } = useOssFiles(NOTICE_FILE_TABLE)
const filesLoading = ref(false)

const isRead = (row) => row?.isRead === true || Number(row?.isRead) === 1
const unreadInList = computed(() => items.value.filter((item) => !isRead(item)).length)

/** 收件箱分页：raw 保留 totalElements；「未读」页签按 isRead=false 过滤。 */
async function load(reset = true) {
  loading.value = true
  loadFailed.value = false
  try {
    const nextPage = reset ? 1 : page.value + 1
    const node = { page: nextPage, size: SIZE }
    if (tab.value === 'unread') node.isRead = false
    const res = await getMyInbox(node)
    const data = res?.data ?? res // raw 返回整个信封
    const rows = normalizeList(data)
    items.value = reset ? rows : [...items.value, ...rows]
    page.value = nextPage
    total.value = Number(data?.totalElements ?? data?.page?.totalElements ?? items.value.length) || 0
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载通知失败', 'error')
  } finally {
    loading.value = false
  }
}

async function refresh() {
  await Promise.all([load(true), refreshUnreadNoticeCount()])
}

/** 打开详情即标记已读；未读页签下该条随即从列表移除。 */
async function openNotice(item) {
  const noticeId = item.noticeId ?? item.id
  try {
    const data = await getNoticeDetail(noticeId)
    detail.value = data || { ...item }
    files.value = []
    filesLoading.value = true
    loadFiles(data?.id ?? noticeId).finally(() => { filesLoading.value = false })
    // 以收件箱行的已读状态为准：详情接口不返回 isRead，已读的不要重复标记（否则角标会多减）
    if (!isRead(item)) {
      await markNoticeRead({ noticeId })
      item.isRead = true
      decreaseUnreadNoticeCount(1)
      if (tab.value === 'unread') {
        items.value = items.value.filter((row) => row !== item)
        total.value = Math.max(0, total.value - 1)
      }
    }
  } catch (error) {
    showToast(error.message || '加载通知详情失败', 'error')
  }
}

function closeDetail() {
  detail.value = null
}

async function markAllRead() {
  const ids = items.value.filter((item) => !isRead(item)).map((item) => item.noticeId ?? item.id).filter(Boolean)
  if (!ids.length || marking.value) return
  marking.value = true
  try {
    await markNoticeRead({ noticeIds: ids })
    items.value.forEach((item) => { item.isRead = true })
    decreaseUnreadNoticeCount(ids.length)
    if (tab.value === 'unread') {
      items.value = []
      total.value = 0
    }
    showToast(`已将 ${ids.length} 条通知标为已读`, 'success')
  } catch (error) {
    showToast(error.message || '操作失败', 'error')
  } finally {
    marking.value = false
  }
}

watch(tab, () => { load(true) })
// 挂载时顶栏 AppHeader 已拉过一次未读数，这里只加载列表；「刷新」按钮两者都刷
onMounted(() => load(true))
</script>

<style scoped>
.inbox-page { position: relative; }

.overview { display: flex; padding: 24px 28px; align-items: center; justify-content: space-between; gap: 12px; }
.overview__eyebrow { color: var(--primary); font-size: 13px; font-weight: 650; }
.overview h1 { margin-top: 7px; font-size: 24px; }
.overview__student { margin-top: 8px; color: var(--muted); font-size: 14px; }

.sub-tabs {
  position: sticky;
  top: 68px;
  z-index: 20;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(6px);
  box-shadow: 0 2px 10px rgba(15, 52, 106, 0.1);
}
.sub-tabs button { min-height: 40px; border: 0; border-radius: 7px; background: transparent; color: #66758a; cursor: pointer; font-size: 14px; }
.sub-tabs button.active { background: var(--primary); color: #fff; font-weight: 650; }
.sub-tabs__badge { margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #eef2f7; color: #607087; font-size: 12px; }
.sub-tabs button.active .sub-tabs__badge { background: rgba(255, 255, 255, 0.22); }

.list { padding: 22px; margin-top: 16px; }
.list-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.list-head h2 { font-size: 17px; }

.notice-list { display: flex; flex-direction: column; gap: 10px; margin-top: 14px; }
.notice { padding: 14px 16px; border: 1px solid var(--line); border-radius: 8px; background: #fafbfd; cursor: pointer; }
.notice--unread { border-color: #b9d2f7; background: #f6faff; }
.notice__main { display: flex; align-items: center; gap: 8px; }
.notice__dot { flex: 0 0 auto; width: 8px; height: 8px; border-radius: 50%; background: #e5484d; }
.notice__main strong { min-width: 0; flex: 1; font-size: 15px; line-height: 1.4; }
.notice__chevron { flex: 0 0 auto; color: #a9b2c0; }
.notice__meta { margin: 6px 0 0; color: var(--muted); font-size: 12px; }
.notice__excerpt { margin: 6px 0 0; color: #38465a; font-size: 13px; line-height: 1.5; white-space: pre-line; display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.load-more { margin-top: 14px; }

.list-empty { display: flex; min-height: 160px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: #98a3b2; font-size: 13px; }
.loading-panel { display: flex; min-height: 120px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--muted); font-size: 13px; }

/* 弹窗 */
.dialog-backdrop { position: fixed; z-index: 60; inset: 0; display: flex; padding: 20px; align-items: center; justify-content: center; background: rgba(15, 30, 52, 0.45); }
.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; text-align: left; }
.dialog__title { font-size: 17px; line-height: 1.4; word-break: break-all; }
.dialog__meta { margin-top: 6px; color: var(--muted); font-size: 12px; }
.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }
.dialog__files { margin-top: 12px; }
.content-box { max-height: 40vh; margin-top: 12px; padding: 12px 14px; overflow: auto; color: #27394f; background: #f6f8fb; border-radius: 6px; font-size: 14px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; }

@media (max-width: 560px) {
  .overview, .list { padding: 16px; }
  .overview h1 { font-size: 21px; }
  .notice { padding: 12px 14px; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
