<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content diary-page" :class="{ 'diary-page--edit': view !== 'list' }">
      <section class="overview surface">
        <div class="overview__main">
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>{{ pageTitle }}</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
        <button v-if="view !== 'list'" class="button button--secondary button--small overview__back" type="button" @click="backToList">
          <ArrowLeft :size="16" />
          返回
        </button>
      </section>

      <!-- 期次列表 -->
      <template v-if="view === 'list'">
        <section v-if="relations.length" class="surface picker">
          <label class="field">
            <span class="field__label">实习记录</span>
            <select v-model="relationKey" class="select" @change="loadPeriods">
              <option v-for="rel in relations" :key="rel.key" :value="rel.key">{{ rel.label }}</option>
            </select>
          </label>
        </section>

        <section class="surface list">
          <div class="list-head">
            <h2>日志期次</h2>
            <button class="button button--secondary button--small" type="button" :disabled="loading" @click="load">
              <LoadingSpinner v-if="loading" :size="14" />
              <RefreshCw v-else :size="14" />
              刷新
            </button>
          </div>
          <div v-if="loading" class="loading-panel loading-panel--short">
            <LoadingSpinner :size="24" />
            <span>正在加载日志期次</span>
          </div>
          <div v-else-if="loadFailed" class="list-empty">
            <p>日志期次加载失败</p>
            <button class="button button--secondary button--small" type="button" @click="load">重试</button>
          </div>
          <div v-else-if="!relations.length" class="list-empty">
            <NotebookPen :size="28" />
            <p>暂无可填写日志的实习记录</p>
            <p class="list-empty__tip">需先在「申请」中完成实习申请并审核通过</p>
          </div>
          <div v-else-if="!periods.length" class="list-empty">
            <NotebookPen :size="28" />
            <p>当前实习项目还没有配置日志期次</p>
          </div>
          <div v-else class="card-list">
            <article v-for="period in periods" :key="period.periodId" class="card" :class="{ 'card--current': period.isCurrent }">
              <div class="card__main">
                <strong>
                  第 {{ period.periodIndex }} 期
                  <span v-if="period.isCurrent" class="tag-current">本期</span>
                </strong>
                <span class="status-tag" :class="`status-tag--${diaryStatusClass(period.diary)}`">{{ diaryStatusText(period.diary) }}</span>
              </div>
              <p class="card__meta card__meta--muted">
                {{ formatDate(period.beginTime) }} ~ {{ formatDate(period.endTime) }}
                <template v-if="diaryScore(period.diary)"> · 成绩 {{ diaryScore(period.diary) }}</template>
              </p>
              <template v-if="period.diary && (period.diary.title || period.diary.content)">
                <p class="card__meta card__meta--title">{{ period.diary.title }}</p>
                <p v-if="period.diary.content" class="card__meta card__meta--clamp">{{ period.diary.content }}</p>
              </template>
              <p v-if="period.diary && Number(period.diary.isAudit) === AUDIT_STATUS.BACK && (period.diary.reason || period.diary.remarks)" class="card__meta card__meta--reject">
                退回原因：{{ period.diary.reason || period.diary.remarks }}
              </p>
              <p v-else-if="period.diary && period.diary.isAllVerified === true && period.diary.remarks" class="card__meta card__meta--pass">
                批阅意见：{{ period.diary.remarks }}
              </p>
              <div class="card__actions">
                <button
                  v-if="canResubmitDiary(period.diary)"
                  class="button button--primary button--small"
                  type="button"
                  @click="openForm(period)"
                >{{ formButtonText(period.diary) }}</button>
                <button
                  v-if="canViewDiary(period.diary)"
                  class="button button--secondary button--small"
                  type="button"
                  @click="openRead(period)"
                >查看</button>
                <button
                  v-if="period.diary"
                  class="button button--secondary button--small"
                  type="button"
                  @click="openProgress(period)"
                >进度</button>
              </div>
            </article>
          </div>
          <p v-if="periods.length" class="list-tip">每期提交后等待校内导师批阅；被退回的期次可修改后重新提交。</p>
        </section>
      </template>

      <!-- 写日志 / 编辑 -->
      <form v-else-if="view === 'form'" class="surface form" novalidate @submit.prevent="persistDiary(false)">
        <p v-if="form.backReason" class="hint hint--warn">退回原因：{{ form.backReason }}</p>
        <p class="hint">第 {{ currentPeriod?.periodIndex }} 期 · {{ formatDate(currentPeriod?.beginTime) }} ~ {{ formatDate(currentPeriod?.endTime) }}</p>
        <label class="field">
          <span class="field__label">日志标题<i>*</i></span>
          <input v-model="form.title" class="select" type="text" maxlength="200" placeholder="请输入日志标题">
        </label>
        <label class="field">
          <span class="field__label">日志内容<i>*</i></span>
          <textarea v-model="form.content" class="select textarea" rows="8" maxlength="5000" placeholder="请记录本期的实习内容、收获与反思"></textarea>
          <span class="field__count">{{ form.content.length }}/5000</span>
        </label>
        <div class="field">
          <span class="field__label">附件（可选，最多 {{ MAX_FILE_COUNT }} 个）</span>
          <button class="button button--secondary button--small" type="button" :disabled="totalFileCount >= MAX_FILE_COUNT" @click="fileInputRef?.click()">
            <Paperclip :size="16" />
            选择文件
          </button>
          <input ref="fileInputRef" class="file-input" type="file" multiple :accept="acceptStr" @change="onFileChange">
          <div v-for="file in existingFiles" :key="file.id" class="file-item">
            <span class="file-item__name">{{ file.fileName }}（{{ formatSize(file.fileSize) }}）</span>
            <a class="file-item__action" :href="downloadUrl(file)" target="_blank" rel="noopener noreferrer">下载</a>
            <button class="file-item__action file-item__action--danger" type="button" @click="removeExisting(file)">删除</button>
          </div>
          <div v-for="(file, index) in newFiles" :key="`new_${index}`" class="file-item">
            <span class="file-item__name">{{ file.name }}（{{ formatSize(file.size) }}）</span>
            <button class="file-item__action file-item__action--danger" type="button" @click="newFiles.splice(index, 1)">移除</button>
          </div>
          <p class="hint">支持 PDF / Word / Excel / PPT / 图片 / 压缩包等，单个不超过 50MB，合计不超过 100MB；附件在保存或提交时上传。</p>
        </div>
      </form>

      <!-- 查看已提交 -->
      <section v-else class="surface form">
        <p class="hint">第 {{ currentPeriod?.periodIndex }} 期 · {{ formatDate(currentPeriod?.beginTime) }} ~ {{ formatDate(currentPeriod?.endTime) }}</p>
        <div class="detail-grid">
          <div class="detail-row">
            <span>状态</span>
            <b><span class="status-tag" :class="`status-tag--${diaryStatusClass(currentPeriod?.diary)}`">{{ diaryStatusText(currentPeriod?.diary) }}</span></b>
          </div>
          <div v-if="diaryScore(currentPeriod?.diary)" class="detail-row"><span>成绩</span><b>{{ diaryScore(currentPeriod?.diary) }}</b></div>
          <div class="detail-row"><span>标题</span><b>{{ currentPeriod?.diary?.title || '—' }}</b></div>
          <div v-if="currentPeriod?.diary?.remarks" class="detail-row detail-row--block"><span>批阅意见</span><b>{{ currentPeriod.diary.remarks }}</b></div>
          <div class="detail-row detail-row--block"><span>日志内容</span><b>{{ currentPeriod?.diary?.content || '—' }}</b></div>
        </div>
        <div v-if="existingFiles.length" class="field">
          <span class="field__label">附件</span>
          <div v-for="file in existingFiles" :key="file.id" class="file-item">
            <span class="file-item__name">{{ file.fileName }}（{{ formatSize(file.fileSize) }}）</span>
            <a class="file-item__action" :href="downloadUrl(file)" target="_blank" rel="noopener noreferrer">下载</a>
          </div>
        </div>
      </section>
    </main>

    <!-- 吸底操作栏 -->
    <div v-if="view === 'form'" class="action-bar">
      <button class="button button--secondary action-bar__half" type="button" :disabled="!!saving" @click="persistDiary(false)">
        <LoadingSpinner v-if="saving === 'draft'" :size="16" />
        保存草稿
      </button>
      <button class="button button--primary action-bar__half action-bar__half--main" type="button" :disabled="!!saving" @click="askSubmit">
        <LoadingSpinner v-if="saving === 'submit'" :size="16" />
        提交
      </button>
    </div>
    <div v-else-if="view === 'read'" class="action-bar">
      <button class="button button--secondary action-bar__block" type="button" @click="backToList">关闭</button>
    </div>

    <!-- 审核进度 -->
    <div v-if="progressVisible" class="dialog-backdrop" @click.self="progressVisible = false">
      <div class="dialog surface">
        <h2>审核进度</h2>
        <p class="dialog__summary">第 {{ progressPeriod?.periodIndex }} 期 · {{ progressPeriod?.diary?.title || '—' }}</p>
        <AuditFlowTimeline :flows="progressFlows" class="dialog__flow" />
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="progressVisible = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- 确认弹窗 -->
    <div v-if="confirm" class="dialog-backdrop" @click.self="confirm = null">
      <div class="dialog surface dialog--confirm">
        <h2>{{ confirm.title }}</h2>
        <p class="dialog__summary dialog__summary--pre">{{ confirm.message }}</p>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" :disabled="!!saving" @click="confirm = null">取消</button>
          <button class="button button--primary" type="button" :disabled="!!saving" @click="confirm.action">
            <LoadingSpinner v-if="saving" :size="16" />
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
import { ArrowLeft, NotebookPen, Paperclip, RefreshCw } from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import AuditFlowTimeline from '@/components/AuditFlowTimeline.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import { DIARY_FILE_TABLE, getDiaryPeriods, getSomeRecordsView, submitDiary } from '@/services/api'
import { AUDIT_STATUS } from '@/services/constants'
import { useNotifier } from '@/services/notifier'
import { formatSize, useOssFiles } from '@/services/ossFiles'
import { loadApprovedRelations, normalizeList } from '@/services/relations'
import { getStoredStudent } from '@/services/storage'
import {
  canResubmitDiary,
  canViewDiary,
  diaryScore,
  diaryStatusClass,
  diaryStatusText,
  formatDate,
  groupFlows,
  parseDateTime
} from '@/services/verify'

const { showToast } = useNotifier()

const MAX_FILE_COUNT = 5

const student = ref(getStoredStudent() || {})
const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})

const view = ref('list') // list / form / read
const loading = ref(false)
const loadFailed = ref(false)
/** '' | 'draft' | 'submit'，兼作按钮 loading 标记 */
const saving = ref('')
const confirm = ref(null)

/** 已审核通过的实习记录（校外岗位 / 校内题目），决定日志归属哪条关系 */
const relations = ref([])
const relationKey = ref('')
const periods = ref([])
const currentPeriod = ref(null)
const form = reactive({ title: '', content: '', backReason: '' })

const progressVisible = ref(false)
const progressPeriod = ref(null)
const progressFlows = ref([])

const { existingFiles, newFiles, fileInputRef, acceptStr, totalFileCount, loadFiles, downloadUrl, removeExisting, onFileChange, uploadNew, resetFiles } = useOssFiles(DIARY_FILE_TABLE)

const currentRelation = computed(() => relations.value.find((rel) => rel.key === relationKey.value) || null)
const pageTitle = computed(() => {
  if (view.value === 'list') return '实习日志'
  const index = currentPeriod.value?.periodIndex ?? '—'
  if (view.value === 'read') return `第 ${index} 期日志`
  return currentPeriod.value?.diary ? `编辑第 ${index} 期日志` : `写第 ${index} 期日志`
})

const diaryIdOf = (diary) => diary?.diaryId ?? diary?.relationId ?? diary?.id ?? null

function formButtonText(diary) {
  if (!diary) return '写日志'
  return Number(diary.isAudit) === AUDIT_STATUS.BACK ? '重新提交' : '继续编辑'
}

function isCurrentPeriod(period) {
  const now = Date.now()
  const begin = parseDateTime(period?.beginTime)
  const end = parseDateTime(period?.endTime)
  return (!begin || now >= begin.getTime()) && (!end || now <= end.getTime())
}

async function loadRelations() {
  relations.value = await loadApprovedRelations(student.value?.id)
  if (!relations.value.some((rel) => rel.key === relationKey.value)) {
    relationKey.value = relations.value[0]?.key || ''
  }
}

/** 某条实习记录的全部期次，每期带日志（未提交为 null）。 */
async function loadPeriods() {
  const relation = currentRelation.value
  if (!relation) {
    periods.value = []
    return
  }
  loading.value = true
  loadFailed.value = false
  try {
    periods.value = normalizeList(await getDiaryPeriods(relation.value, relation.tableName))
      .map((period) => ({ ...period, diary: period.diary || null, isCurrent: isCurrentPeriod(period) }))
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载日志期次失败', 'error')
  } finally {
    loading.value = false
  }
}

async function load() {
  loading.value = true
  try {
    await loadRelations()
  } finally {
    loading.value = false
  }
  await loadPeriods()
}

/** 最近一条退回记录的原因（审核行 ViewVerifyMainDiary，relationId = 日志 id）。 */
async function loadBackReason(diaryId) {
  try {
    const rows = normalizeList(await getSomeRecordsView('ViewVerifyMainDiary',
      { relationId: diaryId, isAudit: AUDIT_STATUS.BACK, sort: 'id', order: 'DESC', page: 1, size: 1 }))
    return rows[0]?.reason || ''
  } catch {
    return ''
  }
}

async function openForm(period) {
  currentPeriod.value = period
  form.title = period.diary?.title || ''
  form.content = period.diary?.content || ''
  form.backReason = ''
  resetFiles()
  view.value = 'form'
  const diaryId = diaryIdOf(period.diary)
  if (!diaryId) return
  loadFiles(diaryId)
  if (Number(period.diary.isAudit) === AUDIT_STATUS.BACK) form.backReason = await loadBackReason(diaryId)
}

function openRead(period) {
  currentPeriod.value = period
  resetFiles()
  view.value = 'read'
  const diaryId = diaryIdOf(period.diary)
  if (diaryId) loadFiles(diaryId)
}

async function openProgress(period) {
  const diaryId = diaryIdOf(period.diary)
  if (!diaryId) return
  try {
    const rows = normalizeList(await getSomeRecordsView('ViewVerifyMainDiary',
      { relationId: diaryId, sort: 'id', order: 'ASC', page: 1, size: 100 }))
    progressFlows.value = groupFlows(rows, (row) => row.relationId).get(Number(diaryId)) || []
    progressPeriod.value = period
    progressVisible.value = true
  } catch (error) {
    showToast(error.message || '加载审核进度失败', 'error')
  }
}

function backToList() {
  view.value = 'list'
}

function validateForm() {
  if (!form.title.trim()) return '请填写日志标题'
  if (!form.content.trim()) return '请填写日志内容'
  return ''
}

/** @param {'draft'|'submit'} mode 保存草稿 / 提交；附件在拿到日志 id 后再上传 */
async function persistDiary(mode) {
  if (saving.value) return
  const error = validateForm()
  if (error) return showToast(error, 'error')
  const relation = currentRelation.value
  if (!relation || !currentPeriod.value) return showToast('未找到实习记录，请返回后重试', 'error')
  saving.value = mode
  confirm.value = null
  try {
    const diaryId = await submitDiary({
      relationId: relation.value,
      tableName: relation.tableName,
      periodId: currentPeriod.value.periodId,
      title: form.title.trim(),
      content: form.content.trim(),
      submit: mode === 'submit'
    })
    if (newFiles.value.length && diaryId) {
      try {
        await uploadNew(diaryId)
      } catch (uploadError) {
        showToast(`${mode === 'submit' ? '日志已提交' : '草稿已保存'}，但附件上传失败：${uploadError.message || '请重新编辑后上传'}`, 'error', 3600)
        view.value = 'list'
        await loadPeriods()
        return
      }
    }
    showToast(mode === 'submit' ? '提交成功，等待老师批阅' : '草稿已保存', 'success')
    view.value = 'list'
    await loadPeriods()
  } catch (submitError) {
    showToast(submitError.message || (mode === 'submit' ? '提交失败' : '保存失败'), 'error')
  } finally {
    saving.value = ''
  }
}

/** 提交前确认：提交后需等老师批阅，期间不能修改。 */
function askSubmit() {
  if (saving.value) return
  const error = validateForm()
  if (error) return showToast(error, 'error')
  confirm.value = {
    title: '确认提交',
    message: `提交第 ${currentPeriod.value?.periodIndex} 期日志？提交后等待老师批阅，期间不能修改。`,
    okText: '确定提交',
    action: () => persistDiary('submit')
  }
}

onMounted(load)
</script>

<style scoped>
.diary-page { position: relative; }

.overview { display: flex; padding: 24px 28px; align-items: center; justify-content: space-between; gap: 12px; }
.overview__eyebrow { color: var(--primary); font-size: 13px; font-weight: 650; }
.overview h1 { margin-top: 7px; font-size: 24px; }
.overview__student { margin-top: 8px; color: var(--muted); font-size: 14px; }
.overview__back { flex: 0 0 auto; }

.picker { padding: 14px 22px; margin-top: 16px; }
.picker .field { margin-top: 0; }
.list { padding: 22px; margin-top: 16px; }
.list-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.list-head h2 { font-size: 17px; }
.list-tip { margin: 14px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }

.card-list { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
.card { padding: 14px 16px; border: 1px solid var(--line); border-radius: 8px; background: #fafbfd; }
.card--current { border-color: #b9d2f7; background: #f6faff; }
.card__main { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.card__main strong { min-width: 0; font-size: 15px; line-height: 1.4; }
.tag-current { margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: var(--primary); color: #fff; font-size: 11px; vertical-align: middle; }
.card__meta { margin: 6px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
.card__meta--muted { color: var(--muted); }
.card__meta--title { color: #27394f; font-weight: 600; }
.card__meta--clamp { display: -webkit-box; overflow: hidden; white-space: pre-line; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.card__meta--reject { padding: 8px 10px; color: #9a520b; background: #fff8ed; border-radius: 6px; }
.card__meta--pass { padding: 8px 10px; color: #12805c; background: #eefaf6; border-radius: 6px; }
.card__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 12px; }

.status-tag { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }
.status-tag--back { background: #fdecec; color: var(--danger); }
.status-tag--none { background: #eef2f7; color: #7a879a; }

/* 表单 */
.form { padding: 22px; }
.field { position: relative; display: flex; flex-direction: column; gap: 6px; margin-top: 16px; }
.field__label { color: #344156; font-size: 13px; font-weight: 650; }
.field__label i { margin-left: 2px; color: var(--danger); font-style: normal; }
.field__count { position: absolute; right: 10px; bottom: 8px; color: #98a3b2; font-size: 12px; }
.select {
  width: 100%;
  min-height: 42px;
  padding: 10px 12px;
  border: 1px solid #cfd7e3;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #38465a;
  font-size: 14px;
}
.select:focus { border-color: var(--primary); }
.textarea { min-height: 180px; resize: vertical; line-height: 1.6; }
.hint { margin: 10px 0 0; color: var(--muted); font-size: 13px; line-height: 1.6; }
.form > .hint:first-child { margin-top: 0; }
.hint--warn { padding: 8px 12px; color: #9a520b; background: #fff8ed; border: 1px solid #f1d6ae; border-radius: 6px; }

.file-input { display: none; }
.file-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; background: #fafbfd; font-size: 13px; }
.file-item__name { min-width: 0; flex: 1; overflow: hidden; color: #38465a; text-overflow: ellipsis; white-space: nowrap; }
.file-item__action { flex: 0 0 auto; padding: 0; background: none; color: var(--primary); cursor: pointer; font-size: 13px; font-weight: 650; }
.file-item__action--danger { color: var(--danger); }

.detail-grid { display: flex; flex-direction: column; margin-top: 14px; gap: 10px; font-size: 13px; }
.detail-row { display: grid; grid-template-columns: 72px 1fr; align-items: start; gap: 0 14px; }
.detail-row > span { color: var(--muted); line-height: 1.6; }
.detail-row b { color: #27394f; font-weight: 600; word-break: break-all; }
.detail-row--block { grid-column: 1 / -1; }
.detail-row--block b { display: block; margin-top: 6px; white-space: pre-wrap; line-height: 1.7; }

.list-empty { display: flex; min-height: 160px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: #98a3b2; font-size: 13px; }
.list-empty__tip { color: var(--muted); font-size: 12px; text-align: center; }
.loading-panel { display: flex; min-height: 120px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--muted); font-size: 13px; }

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
.action-bar__half { flex: 1 1 0; min-height: 44px; white-space: nowrap; }
.action-bar__half--main { flex: 1.3 1 0; }
.action-bar__block { width: 100%; min-height: 44px; }
.diary-page--edit { padding-bottom: calc(132px + env(safe-area-inset-bottom)); }

/* 弹窗 */
.dialog-backdrop { position: fixed; z-index: 60; inset: 0; display: flex; padding: 20px; align-items: center; justify-content: center; background: rgba(15, 30, 52, 0.45); }
.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; text-align: left; }
.dialog h2 { font-size: 17px; }
.dialog--confirm { width: min(400px, 100%); text-align: center; }
.dialog--confirm .dialog__actions button { flex: 1 1 0; }
.dialog__summary { margin-top: 8px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.dialog__summary--pre { white-space: pre-line; }
.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }
.dialog__flow { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--line); }

@media (max-width: 560px) {
  .overview, .picker, .list, .form { padding: 16px; }
  .overview h1 { font-size: 21px; }
  .card { padding: 12px 14px; }
  .card__actions .button { flex: 1 1 0; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
