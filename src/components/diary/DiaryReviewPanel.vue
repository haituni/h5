<template>
  <section class="surface panel">
    <div class="list-head">
      <h2>日志批阅</h2>
      <button class="button button--secondary button--small" type="button" :disabled="loadingOptions || loadingStudents" @click="load">
        <LoadingSpinner v-if="loadingOptions || loadingStudents" :size="14" />
        <RefreshCw v-else :size="14" />
        刷新
      </button>
    </div>
    <p class="panel__hint">显示你指导的学生日志；批阅通过需填写 0 ~ 100 分，退回后学生可修改重提。</p>

    <div v-if="loadingOptions && !internships.length" class="loading-panel loading-panel--short">
      <LoadingSpinner :size="24" />
      <span>正在加载批阅任务</span>
    </div>
    <div v-else-if="!internships.length" class="list-empty">
      <BookCheck :size="28" />
      <p>当前没有待批阅的日志</p>
    </div>
    <template v-else>
      <div class="panel__filters">
        <select v-if="internships.length > 1" v-model="internshipId" class="select" @change="onInternshipChange">
          <option v-for="item in internships" :key="item.internshipId" :value="item.internshipId">{{ item.internshipName }}</option>
        </select>
        <select v-model="periodId" class="select" @change="loadStudents(true)">
          <option v-for="item in periods" :key="item.periodId" :value="item.periodId">{{ periodLabel(item) }}</option>
        </select>
      </div>

      <div v-if="summary" class="chips">
        <div class="chip"><strong>{{ summary.submitted }}</strong><span>已提交</span></div>
        <div class="chip"><strong>{{ summary.notSubmitted }}</strong><span>未提交</span></div>
        <div class="chip chip--warn"><strong>{{ summary.pending }}</strong><span>待批阅</span></div>
      </div>

      <div class="panel-tabs">
        <button type="button" :class="{ active: tab === 'pending' }" @click="switchTab('pending')">
          待批阅<span class="panel-tabs__badge">{{ pendingCount }}</span>
        </button>
        <button type="button" :class="{ active: tab === 'all' }" @click="switchTab('all')">
          全部学生<span class="panel-tabs__badge">{{ totalCount }}</span>
        </button>
      </div>

      <div v-if="loadingStudents" class="loading-panel loading-panel--short">
        <LoadingSpinner :size="24" />
        <span>正在加载学生日志</span>
      </div>
      <div v-else-if="loadFailed" class="list-empty">
        <p>学生日志加载失败</p>
        <button class="button button--secondary button--small" type="button" @click="loadStudents(true)">重试</button>
      </div>
      <div v-else-if="students.length" class="card-list">
        <article v-for="item in students" :key="`${tab}-${item.studentId}`" class="card">
          <div class="card__main">
            <strong>{{ item.studentName || '—' }}</strong>
            <span class="card__account">{{ item.studentAccount }}</span>
            <span class="status-tag" :class="`status-tag--${diaryStatusClass(item.diary)}`">{{ diaryStatusText(item.diary) }}</span>
          </div>
          <p class="card__meta card__meta--muted">{{ item.internshipPostName || item.titleName || '' }}</p>
          <p v-if="item.diary?.title" class="card__meta card__meta--title">{{ item.diary.title }}</p>
          <p v-if="item.diary" class="card__meta">
            提交于 {{ formatDateTime(item.diary.createTime) }}
            <template v-if="diaryScore(item.diary)"> · 成绩 {{ diaryScore(item.diary) }}</template>
          </p>
          <p v-if="item.diary && !canReviewDiary(item.diary) && item.diary.remarks" class="card__meta card__meta--reject">批阅意见：{{ item.diary.remarks }}</p>
          <div class="card__actions">
            <button
              v-if="canReviewDiary(item.diary)"
              class="button button--primary button--small"
              type="button"
              @click="openReview(item)"
            >批阅</button>
            <button
              v-if="item.diary && !canReviewDiary(item.diary)"
              class="button button--secondary button--small"
              type="button"
              @click="openView(item)"
            >查看</button>
          </div>
        </article>
        <button v-if="hasMore" class="button button--secondary button--block load-more" type="button" @click="loadStudents(false)">
          加载更多（已显示 {{ students.length }} / {{ totalCount }}）
        </button>
      </div>
      <div v-else class="list-empty">
        <p>{{ emptyText }}</p>
      </div>
    </template>

    <!-- 批阅弹窗 -->
    <div v-if="review" class="dialog-backdrop" @click.self="closeReview">
      <div class="dialog surface">
        <h2>批阅日志</h2>
        <div class="detail-grid">
          <div class="detail-row"><span>学生</span><b>{{ review.student.studentName }} · {{ review.student.studentAccount }}</b></div>
          <div class="detail-row"><span>期次</span><b>{{ periodLabel(currentPeriod) }}</b></div>
          <div class="detail-row detail-row--block"><span>日志标题</span><b>{{ review.student.diary?.title || '—' }}</b></div>
        </div>
        <div class="content-box">{{ review.student.diary?.content || '（无内容）' }}</div>
        <OssFileList :files="reviewFiles" :loading="filesLoading" class="dialog__files" />
        <div class="field">
          <span class="field__label">批阅结果<i>*</i></span>
          <div class="segment">
            <button
              v-for="option in RESULT_OPTIONS"
              :key="option.value"
              type="button"
              class="segment__btn"
              :class="[`segment__btn--${option.key}`, { active: review.result === option.value }]"
              @click="chooseResult(option.value)"
            >{{ option.label }}</button>
          </div>
        </div>
        <label v-if="review.result === AUDIT_STATUS.PASS" class="field">
          <span class="field__label">评分<i>*</i>（0 ~ 100 分）</span>
          <input v-model="review.score" class="select" type="number" inputmode="decimal" min="0" max="100" step="1" placeholder="请输入 0 ~ 100 的分数">
        </label>
        <label class="field">
          <span class="field__label">{{ reasonLabel }}<i v-if="review.result === AUDIT_STATUS.BACK">*</i></span>
          <textarea v-model="review.reason" class="select textarea" rows="3" maxlength="500" :placeholder="reasonPlaceholder"></textarea>
        </label>
        <div class="field">
          <button class="button button--secondary button--small" type="button" :disabled="aiReviewing || submitting" @click="runAiReview">
            <LoadingSpinner v-if="aiReviewing" :size="14" />
            <Sparkles v-else :size="14" />
            {{ aiReviewing ? 'AI 批阅中，请稍候…' : 'AI 批阅（自动填入评分与意见）' }}
          </button>
        </div>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" :disabled="submitting" @click="closeReview">取消</button>
          <button
            class="button"
            :class="review.result === AUDIT_STATUS.PASS ? 'button--primary' : 'button--danger'"
            type="button"
            :disabled="submitting || review.result == null"
            @click="confirmReview"
          >
            <LoadingSpinner v-if="submitting" :size="16" />
            确定批阅
          </button>
        </div>
      </div>
    </div>

    <!-- 查看弹窗（已批阅 / 退回） -->
    <div v-if="viewer" class="dialog-backdrop" @click.self="viewer = null">
      <div class="dialog surface">
        <h2>日志详情</h2>
        <div class="detail-grid">
          <div class="detail-row"><span>学生</span><b>{{ viewer.studentName }} · {{ viewer.studentAccount }}</b></div>
          <div class="detail-row"><span>状态</span><b><span class="status-tag" :class="`status-tag--${diaryStatusClass(viewer.diary)}`">{{ diaryStatusText(viewer.diary) }}</span></b></div>
          <div v-if="diaryScore(viewer.diary)" class="detail-row"><span>成绩</span><b>{{ diaryScore(viewer.diary) }}</b></div>
          <div class="detail-row detail-row--block"><span>日志标题</span><b>{{ viewer.diary?.title || '—' }}</b></div>
          <div v-if="viewer.diary?.remarks" class="detail-row detail-row--block"><span>批阅意见</span><b>{{ viewer.diary.remarks }}</b></div>
        </div>
        <div class="content-box">{{ viewer.diary?.content || '（无内容）' }}</div>
        <OssFileList :files="reviewFiles" :loading="filesLoading" class="dialog__files" />
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="viewer = null">关闭</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { BookCheck, RefreshCw, Sparkles } from '@lucide/vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import OssFileList from '@/components/OssFileList.vue'
import {
  DIARY_FILE_TABLE,
  aiReviewDiary,
  auditProcess,
  getDiaryInternshipPeriods,
  getDiaryPeriodStudents,
  getDiaryReviewOptions,
  getDiaryReviewStudents
} from '@/services/api'
import { AUDIT_STATUS, AUDIT_STATUS_NAME } from '@/services/constants'
import { useNotifier } from '@/services/notifier'
import { useOssFiles } from '@/services/ossFiles'
import { normalizeList } from '@/services/relations'
import { canReviewDiary, diaryScore, diaryStatusClass, diaryStatusText, formatDateTime, parseDateTime } from '@/services/verify'

const props = defineProps({
  /** 当前登录的校内导师（取 id 过滤所指导的学生） */
  student: { type: Object, required: true }
})

const { showToast } = useNotifier()

const RESULT_OPTIONS = [
  { key: 'pass', value: AUDIT_STATUS.PASS, label: '通过' },
  { key: 'reject', value: AUDIT_STATUS.NOTPASS, label: '不通过' },
  { key: 'back', value: AUDIT_STATUS.BACK, label: '退回修改' }
]
const SIZE = 20

const tab = ref('pending') // pending / all
const loadingOptions = ref(false)
const loadingStudents = ref(false)
const loadFailed = ref(false)
const internships = ref([])
const periods = ref([])
const internshipId = ref('')
const periodId = ref('')
const students = ref([])
const summary = ref(null)
const page = ref(1)
const totalCount = ref(0)
const review = ref(null)
const viewer = ref(null)
const submitting = ref(false)
const aiReviewing = ref(false)

const { existingFiles: reviewFiles, loadFiles } = useOssFiles(DIARY_FILE_TABLE)
const filesLoading = ref(false)

const pendingCount = computed(() => (tab.value === 'pending' ? totalCount.value : summary.value?.pending ?? 0))

const currentPeriod = computed(() => periods.value.find((item) => String(item.periodId) === String(periodId.value)) || null)
const hasMore = computed(() => tab.value === 'pending' && students.value.length < totalCount.value)

function periodLabel(period) {
  if (!period) return '—'
  const begin = period.beginTime ? formatDateTime(period.beginTime).slice(0, 10) : ''
  const end = period.endTime ? formatDateTime(period.endTime).slice(0, 10) : ''
  if (!begin && !end) return `第 ${period.periodIndex} 期`
  return begin === end || !end ? `第 ${period.periodIndex} 期（${begin}）` : `第 ${period.periodIndex} 期（${begin} ~ ${end}）`
}

const emptyText = computed(() => {
  if (!periods.value.length) return '当前项目还没有配置日志期次'
  return tab.value === 'pending' ? '本期没有待批阅的日志' : '本期没有学生的日志记录'
})

const reasonLabel = computed(() => {
  if (review.value?.result === AUDIT_STATUS.PASS) return '批阅意见'
  if (review.value?.result === AUDIT_STATUS.BACK) return '退回原因'
  return '意见'
})
const reasonPlaceholder = computed(() => {
  if (review.value?.result === AUDIT_STATUS.PASS) return '选填，填写后学生可查看'
  if (review.value?.result === AUDIT_STATUS.BACK) return '请说明退回原因，学生可重新提交'
  return '选填'
})

function isCurrentPeriod(period) {
  const now = Date.now()
  const begin = parseDateTime(period?.beginTime)
  const end = parseDateTime(period?.endTime)
  return (!begin || now >= begin.getTime()) && (!end || now <= end.getTime())
}

/** 可批阅的项目与期次由后端按「待审核且审核人为当前用户」给出。 */
async function load() {
  loadingOptions.value = true
  try {
    const data = await getDiaryReviewOptions()
    internships.value = normalizeList(data?.internships)
    if (!internships.value.length) {
      periods.value = []
      students.value = []
      summary.value = null
      return
    }
    if (!internships.value.some((item) => String(item.internshipId) === String(internshipId.value))) {
      internshipId.value = internships.value[0].internshipId
    }
    await loadPeriods()
  } catch (error) {
    showToast(error.message || '加载批阅任务失败', 'error')
  } finally {
    loadingOptions.value = false
  }
}

/** 期次选择器列出项目全部期次；默认落在有待批阅的当前期。 */
async function loadPeriods(preferredPeriodId = null) {
  periods.value = normalizeList(await getDiaryInternshipPeriods(internshipId.value))
    .map((item) => ({ ...item, periodId: item.id ?? item.periodId }))
  if (!periods.value.length) {
    periodId.value = ''
    students.value = []
    summary.value = null
    return
  }
  const pendingIds = new Set(normalizeList(internships.value.find((item) => String(item.internshipId) === String(internshipId.value))?.periods).map((item) => String(item.periodId)))
  const preferred = periods.value.find((item) => preferredPeriodId != null && String(item.periodId) === String(preferredPeriodId))
  const target = preferred
    || periods.value.find((item) => pendingIds.has(String(item.periodId)) && isCurrentPeriod(item))
    || periods.value.find((item) => pendingIds.has(String(item.periodId)))
    || periods.value.find(isCurrentPeriod)
    || periods.value[0]
  periodId.value = target.periodId
  await loadStudents(true)
}

async function onInternshipChange() {
  try {
    await loadPeriods()
  } catch (error) {
    showToast(error.message || '加载期次失败', 'error')
  }
}

function switchTab(next) {
  if (tab.value === next) return
  tab.value = next
  loadStudents(true)
}

async function loadStudents(reset) {
  if (!internshipId.value || !periodId.value) return
  loadingStudents.value = true
  loadFailed.value = false
  try {
    if (tab.value === 'pending') {
      page.value = reset ? 1 : page.value + 1
      const data = await getDiaryReviewStudents(internshipId.value, periodId.value, page.value, SIZE)
      const rows = normalizeList(data?.students).map((item) => ({ ...item, diary: item.diary || null }))
      students.value = reset ? rows : [...students.value, ...rows]
      totalCount.value = Number(data?.total) || students.value.length
      summary.value = {
        submitted: Number(data?.submittedCount) || 0,
        notSubmitted: Number(data?.notSubmittedCount) || 0,
        pending: Number(data?.pendingReviewCount) || 0
      }
    } else {
      const rows = normalizeList(await getDiaryPeriodStudents(internshipId.value, periodId.value, props.student?.id))
        .map((item) => ({ ...item, diary: item.diary || null }))
        .sort((a, b) => String(a.studentAccount || '').localeCompare(String(b.studentAccount || ''), 'zh-Hans-CN'))
      students.value = rows
      totalCount.value = rows.length
      const submitted = rows.filter((item) => item.diary?.submit === true).length
      summary.value = {
        submitted,
        notSubmitted: rows.length - submitted,
        pending: rows.filter((item) => canReviewDiary(item.diary)).length
      }
    }
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载学生日志失败', 'error')
  } finally {
    loadingStudents.value = false
  }
}

async function loadReviewFiles(diaryId) {
  reviewFiles.value = []
  if (!diaryId) return
  filesLoading.value = true
  try {
    await loadFiles(diaryId)
  } finally {
    filesLoading.value = false
  }
}

function openReview(item) {
  review.value = { student: item, result: AUDIT_STATUS.PASS, score: '', reason: '' }
  loadReviewFiles(item.diary?.diaryId ?? item.diary?.relationId)
}

function openView(item) {
  viewer.value = item
  loadReviewFiles(item.diary?.diaryId ?? item.diary?.relationId)
}

function chooseResult(value) {
  if (!review.value) return
  review.value.result = value
}

function closeReview() {
  if (submitting.value || aiReviewing.value) return
  review.value = null
}

/** AI 批阅：对已提交的 pdf/docx 附件调用后端 Coze 工作流，结果回填评分与意见。 */
async function runAiReview() {
  const current = review.value
  const diaryId = current?.student?.diary?.diaryId ?? current?.student?.diary?.relationId
  if (!diaryId) return showToast('缺少日志 ID，无法 AI 批阅', 'error')
  aiReviewing.value = true
  try {
    const data = await aiReviewDiary(diaryId)
    if (data?.aiReviewStatus && data.aiReviewStatus !== 'SUCCESS') return showToast('AI 批阅未成功，请稍后重试', 'error')
    const score = data?.aiReviewScore ?? data?.score
    const comment = data?.aiReviewComment ?? data?.output
    if (score != null) review.value.score = Number(score)
    if (comment) review.value.reason = String(comment).slice(0, 500)
    showToast('AI 批阅完成，已填入评分与意见', 'success')
  } catch (error) {
    showToast(error.message || 'AI 批阅失败', 'error')
  } finally {
    aiReviewing.value = false
  }
}

async function confirmReview() {
  const current = review.value
  if (!current || current.result == null || submitting.value) return
  const score = Number(current.score)
  if (current.result === AUDIT_STATUS.PASS && (current.score === '' || current.score == null || !Number.isFinite(score) || score < 0 || score > 100)) {
    return showToast('请填写 0 ~ 100 的评分', 'error')
  }
  if (current.result === AUDIT_STATUS.BACK && !current.reason.trim()) return showToast('请说明退回原因', 'error')
  const verifyProcessId = current.student.diary?.verifyProcessId ?? current.student.diary?.id
  if (!verifyProcessId) return showToast('缺少审核记录 ID，无法批阅', 'error')
  submitting.value = true
  try {
    const payload = { id: verifyProcessId, isAudit: current.result, reason: current.reason.trim() }
    if (current.result === AUDIT_STATUS.PASS) payload.score = score
    await auditProcess(payload)
    review.value = null
    showToast(`批阅完成：${RESULT_OPTIONS.find((option) => option.value === current.result)?.label || ''}`, 'success')
    // 批阅后待批阅集合变化，重新拉取可批阅项目与期次
    await load()
  } catch (error) {
    showToast(error.message || '批阅失败', 'error')
  } finally {
    submitting.value = false
  }
}

defineExpose({ refresh: load })
onMounted(load)
</script>

<style scoped>
.panel { padding: 22px; margin-top: 16px; }
.list-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.list-head h2 { font-size: 17px; }
.panel__hint { margin: 6px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }

.panel__filters { display: grid; grid-template-columns: 1fr; gap: 10px; margin-top: 14px; }
.select {
  width: 100%;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid #cfd7e3;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #38465a;
  font-size: 14px;
}
.select:focus { border-color: var(--primary); }
.textarea { min-height: 96px; resize: vertical; line-height: 1.5; }

.chips { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
.chip { display: flex; padding: 10px 12px; align-items: baseline; justify-content: space-between; border-radius: 7px; background: #f6f8fb; }
.chip strong { color: #27394f; font-size: 20px; }
.chip span { color: var(--muted); font-size: 12px; }
.chip--warn { background: #fff4e7; }
.chip--warn strong { color: #ad5a06; }

.panel-tabs { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; margin-top: 12px; border-radius: 9px; background: #eef2f7; }
.panel-tabs button { min-height: 38px; border: 0; border-radius: 7px; background: transparent; color: #66758a; cursor: pointer; font-size: 14px; }
.panel-tabs button.active { background: #fff; box-shadow: 0 2px 8px rgba(39, 57, 82, 0.1); color: var(--primary); font-weight: 650; }
.panel-tabs__badge { margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #dde4ee; color: #607087; font-size: 12px; }
.panel-tabs button.active .panel-tabs__badge { background: var(--primary); color: #fff; }

.card-list { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
.card { padding: 14px 16px; border: 1px solid var(--line); border-radius: 8px; background: #fafbfd; }
.card__main { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; }
.card__main strong { font-size: 15px; }
.card__account { color: var(--muted); font-size: 13px; }
.card__main .status-tag { margin-left: auto; }
.card__meta { margin: 6px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
.card__meta--clamp { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.card__meta--title { color: #27394f; font-weight: 600; }
.card__meta--reject { padding: 8px 10px; color: #9a520b; background: #fff8ed; border-radius: 6px; }
.card__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 12px; }
.load-more { margin-top: 4px; }

.status-tag { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }
.status-tag--back { background: #fdecec; color: var(--danger); }
.status-tag--none { background: #eef2f7; color: #7a879a; }

.list-empty { display: flex; min-height: 160px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: #98a3b2; font-size: 13px; }
.loading-panel { display: flex; min-height: 120px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--muted); font-size: 13px; }

/* 弹窗 */
.dialog-backdrop { position: fixed; z-index: 60; inset: 0; display: flex; padding: 20px; align-items: center; justify-content: center; background: rgba(15, 30, 52, 0.45); }
.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; text-align: left; }
.dialog h2 { font-size: 17px; margin-bottom: 4px; }
.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }
.dialog__files { margin-top: 12px; }

.detail-grid { display: flex; flex-direction: column; margin-top: 12px; gap: 10px; font-size: 13px; }
.detail-row { display: grid; grid-template-columns: 72px 1fr; align-items: start; gap: 0 14px; }
.detail-row > span { color: var(--muted); line-height: 1.6; }
.detail-row b { color: #27394f; font-weight: 600; word-break: break-all; }
.detail-row--block { grid-column: 1 / -1; }
.detail-row--block b { display: block; margin-top: 6px; white-space: pre-wrap; line-height: 1.6; }

.content-box { max-height: 220px; margin-top: 12px; padding: 12px 14px; overflow: auto; color: #27394f; background: #f6f8fb; border-radius: 6px; font-size: 13px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; }


.field { display: flex; flex-direction: column; gap: 6px; margin-top: 16px; }
.field__label { color: #344156; font-size: 13px; font-weight: 650; }
.field__label i { margin-left: 2px; color: var(--danger); font-style: normal; }
.segment { display: grid; grid-template-columns: repeat(3, 1fr); padding: 3px; border: 1px solid #cfd7e3; border-radius: 7px; background: #f7f9fc; }
.segment__btn { min-height: 38px; padding: 0 6px; border: 0; border-radius: 5px; background: transparent; color: #66758a; cursor: pointer; font-size: 13px; }
.segment__btn.active { background: #fff; box-shadow: 0 2px 8px rgba(39, 57, 82, 0.12); font-weight: 650; }
.segment__btn--pass.active { color: #12805c; }
.segment__btn--reject.active { color: var(--danger); }
.segment__btn--back.active { color: #ad5a06; }

@media (max-width: 560px) {
  .panel { padding: 16px; }
  .card { padding: 12px 14px; }
  .card__actions .button { flex: 1 1 0; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
