<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content notice-page" :class="{ 'notice-page--form': tab === 'compose' }">
      <section class="overview surface">
        <div>
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>通知</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
        <div class="overview__role" :class="`overview__role--${roleClass}`">
          <span>当前身份</span>
          <strong>{{ roleLabel }}</strong>
        </div>
      </section>

      <div v-if="loadingOptions && !internships.length" class="loading-panel surface">
        <LoadingSpinner :size="28" />
        <span>正在加载实习项目</span>
      </div>
      <template v-else-if="!internships.length">
        <section class="empty-state surface">
          <BellOff :size="30" />
          <h2>暂无可发通知的实习项目</h2>
          <p>需先在实习项目中分配你为指导老师并绑定学生后，才能向学生发送通知。</p>
        </section>
      </template>
      <template v-else>
        <section class="surface picker">
          <label class="field">
            <span class="field__label">实习项目</span>
            <select v-model="internshipId" class="select" @change="onInternshipChange">
              <option v-for="item in internships" :key="item.internshipId" :value="item.internshipId">{{ item.internshipName || `项目 #${item.internshipId}` }}</option>
            </select>
          </label>
        </section>

        <div class="sub-tabs">
          <button type="button" :class="{ active: tab === 'published' }" @click="switchTab('published')">
            已发布<span class="sub-tabs__badge">{{ total }}</span>
          </button>
          <button type="button" :class="{ active: tab === 'compose' }" @click="switchTab('compose')">
            发通知
          </button>
        </div>

        <!-- 已发布 -->
        <section v-if="tab === 'published'" class="surface list">
          <div class="list-head">
            <h2>已发布通知</h2>
            <button class="button button--secondary button--small" type="button" :disabled="loading" @click="loadPublished(true)">
              <LoadingSpinner v-if="loading" :size="14" />
              <RefreshCw v-else :size="14" />
              刷新
            </button>
          </div>
          <div v-if="loading && !notices.length" class="loading-panel loading-panel--short">
            <LoadingSpinner :size="24" />
            <span>正在加载通知</span>
          </div>
          <div v-else-if="loadFailed" class="list-empty">
            <p>通知加载失败</p>
            <button class="button button--secondary button--small" type="button" @click="loadPublished(true)">重试</button>
          </div>
          <div v-else-if="!notices.length" class="list-empty">
            <Bell :size="28" />
            <p>该项目下还没有发布过通知</p>
          </div>
          <template v-else>
            <div class="notice-list">
              <article v-for="item in notices" :key="item.id" class="notice">
                <div class="notice__main">
                  <strong>{{ item.title }}</strong>
                  <button class="notice__remove" type="button" :disabled="deleting" @click="askDelete(item)">删除</button>
                </div>
                <p class="notice__meta">{{ formatDateTime(item.publishTime) }} · {{ item.receiverCount ?? '—' }} 人接收<template v-if="item.readCount != null"> · {{ item.readCount }} 人已读</template></p>
                <p class="notice__excerpt">{{ item.content }}</p>
                <div class="notice__actions">
                  <button class="button button--secondary button--small" type="button" @click="openDetail(item)">查看</button>
                </div>
              </article>
            </div>
            <button v-if="notices.length < total" class="button button--secondary button--block load-more" type="button" :disabled="loading" @click="loadPublished(false)">
              <LoadingSpinner v-if="loading" :size="14" />
              加载更多（已显示 {{ notices.length }} / {{ total }}）
            </button>
          </template>
        </section>

        <!-- 发通知 -->
        <form v-else class="surface form" novalidate @submit.prevent="askPublish">
          <label class="field">
            <span class="field__label">标题<i>*</i></span>
            <input v-model="form.title" class="select" type="text" maxlength="200" placeholder="请输入通知标题">
            <span class="field__count">{{ form.title.length }}/200</span>
          </label>
          <label class="field">
            <span class="field__label">正文<i>*</i></span>
            <textarea v-model="form.content" class="select textarea" rows="6" maxlength="2000" placeholder="请输入通知内容"></textarea>
            <span class="field__count">{{ form.content.length }}/2000</span>
          </label>
          <div class="field">
            <span class="field__label">接收范围</span>
            <div class="segment">
              <button type="button" class="segment__btn" :class="{ active: form.scope === 'all' }" @click="form.scope = 'all'">全部绑定学生</button>
              <button type="button" class="segment__btn" :class="{ active: form.scope === 'partial' }" @click="choosePartial">指定学生</button>
            </div>
            <div v-if="form.scope === 'partial'" class="students">
              <div v-if="studentsLoading" class="loading-panel loading-panel--short"><LoadingSpinner :size="20" /><span>正在加载学生</span></div>
              <template v-else-if="boundStudents.length">
                <label class="student student--all">
                  <input v-model="allSelected" type="checkbox" @change="toggleAll">
                  <span>全选（{{ form.studentIds.length }} / {{ boundStudents.length }}）</span>
                </label>
                <label v-for="stu in boundStudents" :key="stu.studentId" class="student">
                  <input v-model="form.studentIds" type="checkbox" :value="stu.studentId">
                  <span>{{ stu.studentName || '—' }}</span>
                  <small>{{ stu.studentAccount }}</small>
                </label>
              </template>
              <p v-else class="hint">当前项目下没有绑定学生</p>
            </div>
          </div>
          <div class="field">
            <span class="field__label">附件（可选，最多 {{ MAX_FILE_COUNT }} 个）</span>
            <button class="button button--secondary button--small" type="button" :disabled="newFiles.length >= MAX_FILE_COUNT" @click="fileInputRef?.click()">
              <Paperclip :size="16" />
              选择文件
            </button>
            <input ref="fileInputRef" class="file-input" type="file" multiple :accept="acceptStr" @change="onFileChange">
            <div v-for="(file, index) in newFiles" :key="`new_${index}`" class="file-item">
              <span class="file-item__name">{{ file.name }}（{{ formatSize(file.size) }}）</span>
              <button class="file-item__action file-item__action--danger" type="button" @click="newFiles.splice(index, 1)">移除</button>
            </div>
            <p class="hint">附件在发布时上传，单个不超过 50MB。</p>
          </div>
        </form>
      </template>
    </main>

    <!-- 吸底操作栏：发布 -->
    <div v-if="tab === 'compose' && internships.length" class="action-bar">
      <div class="action-bar__status"><Send :size="15" /><span>{{ audienceText }}</span></div>
      <button class="button button--primary action-bar__main" type="button" :disabled="publishing" @click="askPublish">
        <LoadingSpinner v-if="publishing" :size="16" />
        <Send v-else :size="16" />
        发布通知
      </button>
    </div>

    <!-- 通知详情 -->
    <div v-if="detail" class="dialog-backdrop" @click.self="detail = null">
      <div class="dialog surface">
        <h2 class="dialog__title">{{ detail.title }}</h2>
        <p class="dialog__meta">{{ formatDateTime(detail.publishTime) }}<template v-if="detail.internshipName"> · {{ detail.internshipName }}</template><template v-if="detail.readCount != null"> · {{ detail.readCount }} / {{ detail.receiverCount }} 人已读</template></p>
        <div class="content-box">{{ detail.content }}</div>
        <OssFileList :files="files" :loading="filesLoading" class="dialog__files" />
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="detail = null">关闭</button>
        </div>
      </div>
    </div>

    <!-- 确认弹窗 -->
    <div v-if="confirm" class="dialog-backdrop" @click.self="confirm = null">
      <div class="dialog surface dialog--confirm">
        <h2>{{ confirm.title }}</h2>
        <p class="dialog__summary dialog__summary--pre">{{ confirm.message }}</p>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" :disabled="busy" @click="confirm = null">取消</button>
          <button class="button" :class="confirm.danger ? 'button--danger' : 'button--primary'" type="button" :disabled="busy" @click="confirm.action">
            <LoadingSpinner v-if="busy" :size="16" />
            {{ confirm.okText }}
          </button>
        </div>
      </div>
    </div>

    <MobileNav />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { Bell, BellOff, Paperclip, RefreshCw, Send } from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import OssFileList from '@/components/OssFileList.vue'
import {
  NOTICE_FILE_TABLE,
  deleteNotice,
  getMyPublishedNotices,
  getNoticeBoundStudents,
  getNoticeDetail,
  getNoticeMyInternships,
  publishNotice
} from '@/services/api'
import { useNotifier } from '@/services/notifier'
import { formatSize, useOssFiles } from '@/services/ossFiles'
import { normalizeList } from '@/services/relations'
import { getStoredStudent, isCounselorUser, isSchoolTeacherUser } from '@/services/storage'
import { formatDateTime } from '@/services/verify'

const { showToast } = useNotifier()

const SIZE = 20
const MAX_FILE_COUNT = 5

const student = ref(getStoredStudent() || {})
const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})
const roleLabel = computed(() => {
  if (isCounselorUser(student.value)) return '辅导员'
  return isSchoolTeacherUser(student.value) ? '指导老师' : '老师'
})
const roleClass = computed(() => (isCounselorUser(student.value) ? 'counselor' : 'teacher'))

const tab = ref('published') // published / compose
const loadingOptions = ref(false)
const loading = ref(false)
const loadFailed = ref(false)
const deleting = ref(false)
const publishing = ref(false)
const internships = ref([])
const internshipId = ref('')
const notices = ref([])
const page = ref(1)
const total = ref(0)
const boundStudents = ref([])
const studentsLoading = ref(false)
const detail = ref(null)
const confirm = ref(null)
const form = reactive({ title: '', content: '', scope: 'all', studentIds: [] })

const { newFiles, fileInputRef, acceptStr, onFileChange, uploadNew, resetFiles } = useOssFiles(NOTICE_FILE_TABLE)
const { existingFiles: files, loadFiles } = useOssFiles(NOTICE_FILE_TABLE)
const filesLoading = ref(false)

const busy = computed(() => publishing.value || deleting.value)
const currentInternship = computed(() => internships.value.find((item) => String(item.internshipId) === String(internshipId.value)) || null)
const allSelected = computed({
  get: () => boundStudents.value.length > 0 && form.studentIds.length === boundStudents.value.length,
  set: () => {} // 通过 @change 统一处理
})
const audienceText = computed(() => {
  if (form.scope === 'all') return '发给该项目下全部绑定学生'
  return form.studentIds.length ? `发给已选的 ${form.studentIds.length} 名学生` : '请选择接收学生'
})

async function loadOptions() {
  loadingOptions.value = true
  try {
    internships.value = normalizeList(await getNoticeMyInternships())
    if (!internships.value.some((item) => String(item.internshipId) === String(internshipId.value))) {
      internshipId.value = internships.value[0]?.internshipId ?? ''
    }
  } catch (error) {
    internships.value = []
    showToast(error.message || '加载实习项目失败', 'error')
  } finally {
    loadingOptions.value = false
  }
}

/** 已发布列表分页；raw 保留 totalElements */
async function loadPublished(reset = true) {
  if (!internshipId.value) return
  loading.value = true
  loadFailed.value = false
  try {
    const nextPage = reset ? 1 : page.value + 1
    const res = await getMyPublishedNotices({ internshipId: Number(internshipId.value), page: nextPage, size: SIZE })
    const data = res?.data ?? res // raw 返回整个信封
    const rows = normalizeList(data)
    notices.value = reset ? rows : [...notices.value, ...rows]
    page.value = nextPage
    total.value = Number(data?.totalElements ?? data?.page?.totalElements ?? notices.value.length) || 0
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载已发布通知失败', 'error')
  } finally {
    loading.value = false
  }
}

function switchTab(next) {
  if (tab.value === next) return
  tab.value = next
  if (next === 'compose' && form.scope === 'partial' && !boundStudents.value.length) loadBoundStudents()
}

async function onInternshipChange() {
  notices.value = []
  total.value = 0
  boundStudents.value = []
  form.studentIds = []
  if (tab.value === 'published') await loadPublished(true)
  else if (form.scope === 'partial') await loadBoundStudents()
}

async function loadBoundStudents() {
  if (!internshipId.value) return
  studentsLoading.value = true
  try {
    boundStudents.value = normalizeList(await getNoticeBoundStudents(Number(internshipId.value)))
    form.studentIds = form.studentIds.filter((id) => boundStudents.value.some((stu) => String(stu.studentId) === String(id)))
  } catch (error) {
    boundStudents.value = []
    showToast(error.message || '加载学生失败', 'error')
  } finally {
    studentsLoading.value = false
  }
}

function choosePartial() {
  form.scope = 'partial'
  if (!boundStudents.value.length) loadBoundStudents()
}

function toggleAll(event) {
  form.studentIds = event.target.checked ? boundStudents.value.map((stu) => stu.studentId) : []
}

async function openDetail(item) {
  try {
    const data = await getNoticeDetail(item.id)
    detail.value = data || item
    files.value = []
    filesLoading.value = true
    loadFiles(item.id).finally(() => { filesLoading.value = false })
  } catch (error) {
    showToast(error.message || '加载通知详情失败', 'error')
  }
}

function resetForm() {
  form.title = ''
  form.content = ''
  form.scope = 'all'
  form.studentIds = []
  resetFiles()
}

/** 发布前确认：说明发给多少人，附件随通知一起上传。 */
function askPublish() {
  if (publishing.value) return
  if (!form.title.trim()) return showToast('请输入通知标题', 'error')
  if (!form.content.trim()) return showToast('请输入通知正文', 'error')
  if (form.scope === 'partial' && !form.studentIds.length) return showToast('请至少选择一名学生', 'error')
  const audience = form.scope === 'all' ? '该项目下全部绑定学生' : `已选的 ${form.studentIds.length} 名学生`
  confirm.value = {
    title: '确认发布',
    message: `将通知「${form.title.trim()}」发送给${audience}${newFiles.value.length ? `，并上传 ${newFiles.value.length} 个附件` : ''}。发布后不可修改，是否继续？`,
    okText: '确定发布',
    action: async () => {
      publishing.value = true
      try {
        const node = { internshipId: Number(internshipId.value), title: form.title.trim(), content: form.content.trim() }
        if (form.scope === 'partial') node.studentIds = [...form.studentIds]
        const data = await publishNotice(node)
        const noticeId = data?.noticeId
        if (noticeId && newFiles.value.length) await uploadNew(noticeId)
        confirm.value = null
        showToast(`已发送给 ${Number(data?.receiverCount) || 0} 名学生`, 'success')
        resetForm()
        tab.value = 'published'
        await loadPublished(true)
      } catch (error) {
        confirm.value = null
        showToast(error.message || '发布失败', 'error')
      } finally {
        publishing.value = false
      }
    }
  }
}

function askDelete(item) {
  confirm.value = {
    title: '确认删除',
    message: `删除通知「${item.title}」？删除后学生端不再显示。`,
    okText: '确定删除',
    danger: true,
    action: async () => {
      deleting.value = true
      try {
        await deleteNotice(item.id)
        confirm.value = null
        notices.value = notices.value.filter((row) => row !== item)
        total.value = Math.max(0, total.value - 1)
        showToast('已删除', 'success')
      } catch (error) {
        confirm.value = null
        showToast(error.message || '删除失败', 'error')
      } finally {
        deleting.value = false
      }
    }
  }
}

onMounted(async () => {
  await loadOptions()
  await loadPublished(true)
})
</script>

<style scoped>
.notice-page { position: relative; }

.overview { display: flex; min-height: 130px; padding: 24px 28px; align-items: center; justify-content: space-between; }
.overview__eyebrow { color: var(--primary); font-size: 13px; font-weight: 650; }
.overview h1 { margin-top: 7px; font-size: 24px; }
.overview__student { margin-top: 8px; color: var(--muted); font-size: 14px; }
.overview__role { display: flex; min-width: 132px; padding: 14px 16px; flex-direction: column; border: 1px solid #bfe1d5; border-radius: 7px; background: #eefaf6; color: #0e7252; }
.overview__role--counselor { border-color: #c9d8f5; background: #eef4ff; color: #1d54b0; }
.overview__role span { font-size: 12px; font-weight: 650; }
.overview__role strong { margin-top: 4px; font-size: 15px; }

.empty-state { display: flex; padding: 36px 22px; margin-top: 16px; align-items: center; flex-direction: column; gap: 10px; text-align: center; color: #98a3b2; }
.empty-state h2 { margin-top: 4px; color: #38465a; font-size: 16px; }
.empty-state p { max-width: 420px; margin: 0; color: var(--muted); font-size: 13px; line-height: 1.7; }

.picker { padding: 14px 22px; margin-top: 16px; }
.picker .field { margin-top: 0; }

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
.notice { padding: 14px 16px; border: 1px solid var(--line); border-radius: 8px; background: #fafbfd; }
.notice__main { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.notice__main strong { min-width: 0; font-size: 15px; line-height: 1.4; word-break: break-all; }
.notice__remove { flex: 0 0 auto; padding: 0; background: none; color: var(--danger); cursor: pointer; font-size: 13px; font-weight: 650; }
.notice__meta { margin: 6px 0 0; color: var(--muted); font-size: 12px; }
.notice__excerpt { margin: 6px 0 0; color: #38465a; font-size: 13px; line-height: 1.5; white-space: pre-line; display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.notice__actions { display: flex; justify-content: flex-end; margin-top: 10px; }
.load-more { margin-top: 14px; }

/* 表单 */
.form { padding: 22px; margin-top: 16px; }
.field { position: relative; display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.field:first-child { margin-top: 0; }
.field__label { color: #344156; font-size: 13px; font-weight: 650; }
.field__label i { margin-left: 2px; color: var(--danger); font-style: normal; }
.field__count { position: absolute; right: 10px; bottom: 8px; color: #98a3b2; font-size: 12px; }
.select { width: 100%; min-height: 42px; padding: 10px 12px; border: 1px solid #cfd7e3; border-radius: 7px; outline: 0; background: #fff; color: #38465a; font-size: 14px; }
.select:focus { border-color: var(--primary); }
.textarea { min-height: 160px; resize: vertical; line-height: 1.6; }
.hint { margin: 8px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }

.segment { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; border: 1px solid #cfd7e3; border-radius: 7px; background: #f7f9fc; }
.segment__btn { min-height: 38px; border: 0; border-radius: 5px; background: transparent; color: #66758a; cursor: pointer; font-size: 13px; }
.segment__btn.active { background: #fff; box-shadow: 0 2px 8px rgba(39, 57, 82, 0.12); color: var(--primary); font-weight: 650; }

.students { display: flex; flex-direction: column; gap: 6px; max-height: 260px; padding: 8px; overflow: auto; border: 1px solid var(--line); border-radius: 7px; background: #fafbfd; }
.student { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 6px 8px; border-radius: 6px; font-size: 14px; cursor: pointer; }
.student:hover { background: #f1f5fa; }
.student--all { border-bottom: 1px solid var(--line); border-radius: 0; font-weight: 650; }
.student input { width: 18px; height: 18px; margin: 0; accent-color: var(--primary); }
.student small { margin-left: auto; color: var(--muted); font-size: 12px; }

.file-input { display: none; }
.file-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; background: #fafbfd; font-size: 13px; }
.file-item__name { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-item__action { flex: 0 0 auto; padding: 0; background: none; color: var(--primary); cursor: pointer; font-size: 13px; font-weight: 650; }
.file-item__action--danger { color: var(--danger); }

.list-empty { display: flex; min-height: 160px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: #98a3b2; font-size: 13px; }
.loading-panel { display: flex; min-height: 160px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--muted); font-size: 13px; }
.loading-panel--short { min-height: 120px; }

/* 吸底操作栏 */
.action-bar {
  position: fixed;
  z-index: 35;
  right: 0;
  bottom: calc(64px + env(safe-area-inset-bottom));
  left: 0;
  display: flex;
  max-width: 880px;
  margin: 0 auto;
  padding: 10px 14px;
  align-items: center;
  gap: 12px;
  background: #fff;
  border-top: 1px solid var(--line);
  box-shadow: 0 -6px 16px rgba(15, 52, 106, 0.1);
}
.action-bar__status { display: flex; min-width: 0; flex: 1 1 0; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; }
.action-bar__status span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.action-bar__main { flex: 0 0 auto; min-width: 132px; white-space: nowrap; }
.notice-page--form { padding-bottom: calc(132px + env(safe-area-inset-bottom)); }

/* 弹窗 */
.dialog-backdrop { position: fixed; z-index: 60; inset: 0; display: flex; padding: 20px; align-items: center; justify-content: center; background: rgba(15, 30, 52, 0.45); }
.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; text-align: left; }
.dialog--confirm { width: min(400px, 100%); text-align: center; }
.dialog--confirm .dialog__actions button { flex: 1 1 0; }
.dialog__title { font-size: 17px; line-height: 1.4; word-break: break-all; }
.dialog__meta { margin-top: 6px; color: var(--muted); font-size: 12px; }
.dialog__summary { margin-top: 8px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.dialog__summary--pre { white-space: pre-line; }
.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }
.dialog__files { margin-top: 12px; }
.content-box { max-height: 40vh; margin-top: 12px; padding: 12px 14px; overflow: auto; color: #27394f; background: #f6f8fb; border-radius: 6px; font-size: 14px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; }

@media (max-width: 560px) {
  .overview, .picker, .list, .form { padding: 16px; }
  .overview h1 { font-size: 21px; }
  .overview__role { min-width: 0; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
