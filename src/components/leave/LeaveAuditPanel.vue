<template>
  <section class="surface panel">
    <div class="list-head">
      <h2>请假审核</h2>
      <button class="button button--secondary button--small" type="button" :disabled="loading" @click="load">
        <LoadingSpinner v-if="loading" :size="14" />
        <RefreshCw v-else :size="14" />
        刷新
      </button>
    </div>
    <p class="panel__hint">显示由你审核的请假单；多级审核时仅当前级别审核人可见。</p>

    <div class="panel__filters">
      <select v-if="projects.length > 1" v-model="projectId" class="select">
        <option value="">全部项目（{{ projects.length }}）</option>
        <option v-for="item in projects" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select>
      <input v-model="keyword" class="select" type="search" placeholder="姓名 / 学号" aria-label="按姓名或学号筛选">
    </div>

    <div class="panel-tabs">
      <button type="button" :class="{ active: tab === 'pending' }" @click="tab = 'pending'">
        待我审核<span class="panel-tabs__badge">{{ countOf('pending') }}</span>
      </button>
      <button type="button" :class="{ active: tab === 'done' }" @click="tab = 'done'">
        已处理<span class="panel-tabs__badge">{{ countOf('done') }}</span>
      </button>
    </div>

    <div v-if="loading" class="loading-panel loading-panel--short">
      <LoadingSpinner :size="24" />
      <span>正在加载请假单</span>
    </div>
    <div v-else-if="loadFailed" class="list-empty">
      <p>请假单加载失败</p>
      <button class="button button--secondary button--small" type="button" @click="load">重试</button>
    </div>
    <div v-else-if="filtered.length" class="card-list">
      <article v-for="leave in filtered" :key="leave.id" class="card">
        <div class="card__main">
          <strong>{{ leave.studentName || '—' }}</strong>
          <span class="card__account">{{ leave.studentAccount }}</span>
          <span class="status-tag" :class="`status-tag--${auditStatusClass(leave.status)}`">{{ auditStatusText(leave.status) }}</span>
        </div>
        <p class="card__meta card__meta--muted">{{ leave.projectName }} · {{ leave.modeLabel }}<template v-if="leave.teacherName"> · 指导老师 {{ leave.teacherName }}</template></p>
        <p class="card__time">
          {{ formatDateTime(leave.startTime) }} → {{ formatDateTime(leave.endTime) }}
          <template v-if="leave.duration"> · {{ leave.duration }}</template>
        </p>
        <p class="card__meta card__meta--clamp">{{ leave.remarks }}</p>
        <p v-if="leave.status === AUDIT_STATUS.SUBMIT && leave.levelName" class="card__meta card__meta--muted">当前级别：{{ leave.levelName }}</p>
        <p v-else-if="leave.status !== AUDIT_STATUS.SUBMIT && leave.latest?.reason" class="card__meta card__meta--reject">审核意见：{{ leave.latest.reason }}</p>
        <div class="card__actions">
          <button class="button button--secondary button--small" type="button" @click="openProgress(leave)">进度</button>
          <button
            class="button button--small"
            :class="leave.status === AUDIT_STATUS.PASS ? 'button--danger' : 'button--primary'"
            type="button"
            :disabled="acting"
            @click="openAudit(leave)"
          >{{ auditButtonText(leave) }}</button>
        </div>
      </article>
    </div>
    <div v-else class="list-empty">
      <CalendarCheck :size="28" />
      <p>{{ emptyText }}</p>
    </div>

    <!-- 审核弹窗 -->
    <div v-if="audit" class="dialog-backdrop" @click.self="closeAudit">
      <div class="dialog surface">
        <h2>{{ audit.title }}</h2>
        <div class="detail-grid">
          <div class="detail-row"><span>学生</span><b>{{ audit.leave.studentName }} · {{ audit.leave.studentAccount }}</b></div>
          <div class="detail-row"><span>请假时间</span><b>{{ formatDateTime(audit.leave.startTime) }} → {{ formatDateTime(audit.leave.endTime) }}</b></div>
          <div class="detail-row detail-row--block"><span>请假原因</span><b>{{ audit.leave.remarks || '—' }}</b></div>
        </div>
        <div class="field">
          <span class="field__label">审核结果<i>*</i></span>
          <div class="segment" :class="{ 'segment--single': audit.options.length === 1 }">
            <button
              v-for="option in audit.options"
              :key="option.value"
              type="button"
              class="segment__btn"
              :class="[`segment__btn--${option.key}`, { active: audit.result === option.value }]"
              @click="chooseResult(option.value)"
            >{{ option.label }}</button>
          </div>
        </div>
        <label class="field">
          <span class="field__label">审核理由<i>*</i></span>
          <textarea v-model="audit.reason" class="select textarea" rows="3" maxlength="500" placeholder="请输入审核理由"></textarea>
        </label>
        <p v-if="audit.recall" class="hint hint--warn">该请假已审核通过，退回后学生需修改并重新提交。</p>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" :disabled="acting" @click="closeAudit">取消</button>
          <button
            class="button"
            :class="audit.result === AUDIT_STATUS.PASS ? 'button--primary' : 'button--danger'"
            type="button"
            :disabled="acting || audit.result == null"
            @click="confirmAudit"
          >
            <LoadingSpinner v-if="acting" :size="16" />
            {{ audit.recall ? '确定退回' : '确定审核' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 审核进度 -->
    <div v-if="progressVisible" class="dialog-backdrop" @click.self="progressVisible = false">
      <div class="dialog surface">
        <h2>审核进度</h2>
        <div class="detail-grid">
          <div class="detail-row"><span>学生</span><b>{{ progressLeave?.studentName }} · {{ progressLeave?.studentAccount }}</b></div>
          <div class="detail-row"><span>请假时间</span><b>{{ formatDateTime(progressLeave?.startTime) }} → {{ formatDateTime(progressLeave?.endTime) }}</b></div>
          <div class="detail-row detail-row--block"><span>请假原因</span><b>{{ progressLeave?.remarks || '—' }}</b></div>
        </div>
        <AuditFlowTimeline :flows="progressLeave?.flows || []" :process="progressLeave?.process" class="dialog__flow" />
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="progressVisible = false">关闭</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { CalendarCheck, RefreshCw } from '@lucide/vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import AuditFlowTimeline from '@/components/AuditFlowTimeline.vue'
import { auditProcess, queryEncrypted } from '@/services/api'
import { AUDIT_STATUS, AUDIT_STATUS_NAME, LEAVE_PROCESS_NAME, SEARCH_OPERATOR } from '@/services/constants'
import { useNotifier } from '@/services/notifier'
import {
  auditStatusClass,
  auditStatusText,
  durationText,
  flowLevelLabel,
  formatDateTime,
  groupFlows,
  isVisibleToVerifier
} from '@/services/verify'

const props = defineProps({
  /** 当前登录的辅导员 / 老师（取 id 作为审核人） */
  student: { type: Object, required: true }
})

const { showToast } = useNotifier()

const tab = ref('pending') // pending / done
const loading = ref(false)
const loadFailed = ref(false)
const acting = ref(false)
const leaves = ref([])
const processById = reactive(new Map())
const projectId = ref('')
const keyword = ref('')
const audit = ref(null)
const progressVisible = ref(false)
const progressLeave = ref(null)

const num = (v) => {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) ? null : n
}

function normalizeList(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.content)) return data.content
  if (Array.isArray(data?.records)) return data.records
  return []
}

/**
 * 加载与我相关的请假审核：
 * 1) 先取「我是审核人之一」的审核行（verifyUserId 为管道分隔的多值，用 FIND_IN）；
 * 2) 再取这些请假单的全部审核行，按最新一行判断当前状态——多级审核时我审过的行未必是最新行；
 * 3) 可见性规则与 PC 端 useVerifyFilter 一致，由数据决定范围，不按身份写死。
 */
async function load() {
  const uid = props.student?.id
  if (!uid) return
  loading.value = true
  loadFailed.value = false
  try {
    const mine = normalizeList(await queryEncrypted(
      'ViewLeaveAuditFlow',
      { verifyUserId: uid },
      { verifyUserId: SEARCH_OPERATOR.FIND_IN },
      { sort: 'verifyProcessId', order: 'DESC', size: 1000 }
    ))
    const relatedIds = [...new Set(mine.map((row) => num(row.leaveId)).filter(Boolean))]
    if (!relatedIds.length) {
      leaves.value = []
      return
    }
    const flowMap = groupFlows(normalizeList(await queryEncrypted(
      'ViewLeaveAuditFlow',
      { leaveId: relatedIds.join(',') },
      { leaveId: SEARCH_OPERATOR.IN },
      { sort: 'verifyProcessId', order: 'ASC', size: 2000 }
    )))
    const visibleIds = relatedIds.filter((id) => isVisibleToVerifier(flowMap.get(id)?.at(-1), uid))
    if (!visibleIds.length) {
      leaves.value = []
      return
    }
    const details = normalizeList(await queryEncrypted(
      'ViewLeaveUniversalDetails',
      { leaveId: visibleIds.join(',') },
      { leaveId: SEARCH_OPERATOR.IN },
      { sort: 'leaveId', order: 'DESC', size: 1000 }
    ))
    // 流程配置（含项目名称）；按「请假」名称模糊查询，避免拉全量流程
    const processes = normalizeList(await queryEncrypted(
      'ViewRelProcessInternship',
      { processTypeName: LEAVE_PROCESS_NAME },
      { processTypeName: SEARCH_OPERATOR.LIKE },
      { page: 1, size: 1000 }
    ))
    processById.clear()
    for (const row of processes) processById.set(String(row.id), row)
    leaves.value = details
      .map((row) => {
        const flows = flowMap.get(num(row.leaveId)) || []
        return buildLeave(row, flows)
      })
      .filter((leave) => leave.latest)
    if (projectId.value && !projects.value.some((item) => String(item.id) === String(projectId.value))) projectId.value = ''
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载请假单失败', 'error')
  } finally {
    loading.value = false
  }
}

function buildLeave(row, flows) {
  const latest = flows[flows.length - 1] || null
  const process = latest?.processId != null ? processById.get(String(latest.processId)) || null : null
  const mode = String(row.internshipMode || '').toUpperCase() === 'INTERNAL' ? 'INTERNAL' : 'EXTERNAL'
  return {
    ...row,
    id: num(row.leaveId),
    flows,
    latest,
    process,
    status: latest ? num(latest.isAudit) : null,
    projectName: process?.internshipName || (mode === 'INTERNAL' ? '校内实习' : '校外实习'),
    modeLabel: mode === 'INTERNAL' ? '校内实习' : '校外实习',
    duration: durationText(row.startTime, row.endTime),
    levelName: latest ? flowLevelLabel(latest, flows.length - 1, flows, process) : ''
  }
}

const projects = computed(() => {
  const map = new Map()
  for (const leave of leaves.value) {
    const id = leave.latest?.processId
    if (id == null || map.has(String(id))) continue
    map.set(String(id), { id, name: leave.projectName })
  }
  return [...map.values()]
})

function matchesKeyword(leave) {
  const text = keyword.value.trim()
  if (!text) return true
  return String(leave.studentName || '').includes(text) || String(leave.studentAccount || '').includes(text)
}

const filtered = computed(() => leaves.value.filter((leave) => {
  const isPending = leave.status === AUDIT_STATUS.SUBMIT
  if (tab.value === 'pending' ? !isPending : isPending) return false
  if (projectId.value && String(leave.latest?.processId) !== String(projectId.value)) return false
  return matchesKeyword(leave)
}))

function countOf(key) {
  const list = leaves.value.filter((leave) => (key === 'pending') === (leave.status === AUDIT_STATUS.SUBMIT))
  if (!projectId.value) return list.length
  return list.filter((leave) => String(leave.latest?.processId) === String(projectId.value)).length
}

const emptyText = computed(() => {
  if (keyword.value.trim()) return '没有匹配的请假单'
  return tab.value === 'pending' ? '当前没有待你审核的请假' : '还没有已处理的请假'
})

function auditButtonText(leave) {
  if (leave.status === AUDIT_STATUS.PASS) return '退回'
  if (leave.status === AUDIT_STATUS.NOTPASS) return '重新审核'
  return '审核'
}

// ── 审核 ──
const AUDIT_OPTIONS = [
  { key: 'pass', value: AUDIT_STATUS.PASS, label: AUDIT_STATUS_NAME[AUDIT_STATUS.PASS] },
  { key: 'reject', value: AUDIT_STATUS.NOTPASS, label: '不通过' },
  { key: 'back', value: AUDIT_STATUS.BACK, label: '退回修改' }
]

function openAudit(leave) {
  const status = leave.status
  const recall = status === AUDIT_STATUS.PASS
  audit.value = {
    leave,
    recall,
    title: recall ? '退回已通过的请假' : status === AUDIT_STATUS.NOTPASS ? '重新审核' : '请假审核',
    options: recall ? AUDIT_OPTIONS.filter((option) => option.value === AUDIT_STATUS.BACK) : AUDIT_OPTIONS,
    // 已通过的记录只能退回；不通过 / 待审核的默认选中「通过」
    result: recall ? AUDIT_STATUS.BACK : AUDIT_STATUS.PASS,
    reason: recall ? AUDIT_STATUS_NAME[AUDIT_STATUS.BACK] : AUDIT_STATUS_NAME[AUDIT_STATUS.PASS]
  }
}

function chooseResult(value) {
  if (!audit.value) return
  audit.value.result = value
  // 理由未填写或仍是默认状态文案时，跟随切换为对应状态文案（与 PC 端 DlgVerify 一致）
  if (!audit.value.reason.trim() || Object.values(AUDIT_STATUS_NAME).includes(audit.value.reason.trim())) {
    audit.value.reason = AUDIT_OPTIONS.find((option) => option.value === value)?.label || ''
  }
}

function closeAudit() {
  if (acting.value) return
  audit.value = null
}

async function confirmAudit() {
  const current = audit.value
  if (!current || current.result == null) return
  if (!current.reason.trim()) return showToast('请输入审核理由', 'error')
  const verifyProcessId = num(current.leave.latest?.verifyProcessId) ?? num(current.leave.latest?.id)
  if (!verifyProcessId) return showToast('未找到审核流程记录，无法审核', 'error')
  acting.value = true
  try {
    await auditProcess({ id: verifyProcessId, isAudit: current.result, reason: current.reason.trim(), verifyUserId: props.student.id })
    const label = AUDIT_OPTIONS.find((option) => option.value === current.result)?.label || '已完成'
    audit.value = null
    showToast(`审核完成：${label}`, 'success')
    await load()
  } catch (error) {
    showToast(error.message || '审核失败', 'error')
  } finally {
    acting.value = false
  }
}

function openProgress(leave) {
  progressLeave.value = leave
  progressVisible.value = true
}

defineExpose({ refresh: load })
onMounted(load)
</script>

<style scoped>
.panel { padding: 22px; margin-top: 16px; }
.list-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.list-head h2 { font-size: 17px; }
.panel__hint { margin: 6px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }

.panel__filters { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
.panel__filters .select:first-child:last-child { grid-column: 1 / -1; }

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
.card__time { margin: 6px 0 0; color: #38465a; font-size: 13px; line-height: 1.5; }
.card__meta { margin: 6px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
.card__meta--clamp { display: -webkit-box; overflow: hidden; color: #38465a; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.card__meta--reject { padding: 8px 10px; color: #9a520b; background: #fff8ed; border-radius: 6px; }
.card__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 12px; }

.status-tag { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }

.list-empty { display: flex; min-height: 160px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: #98a3b2; font-size: 13px; }
.loading-panel { display: flex; min-height: 120px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--muted); font-size: 13px; }

/* 弹窗 */
.dialog-backdrop { position: fixed; z-index: 60; inset: 0; display: flex; padding: 20px; align-items: center; justify-content: center; background: rgba(15, 30, 52, 0.45); }
.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; }
.dialog h2 { font-size: 17px; }
.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }
.dialog__flow { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--line); }

.detail-grid { display: flex; flex-direction: column; margin-top: 12px; gap: 10px; font-size: 13px; text-align: left; }
.detail-row { display: grid; grid-template-columns: 72px 1fr; align-items: start; gap: 0 14px; }
.detail-row span { color: var(--muted); line-height: 1.6; }
.detail-row b { color: #27394f; font-weight: 600; word-break: break-all; }
.detail-row--block { grid-column: 1 / -1; }
.detail-row--block b { display: block; margin-top: 6px; white-space: pre-wrap; line-height: 1.6; }

.field { display: flex; flex-direction: column; gap: 6px; margin-top: 16px; text-align: left; }
.field__label { color: #344156; font-size: 13px; font-weight: 650; }
.field__label i { margin-left: 2px; color: var(--danger); font-style: normal; }
.segment { display: grid; grid-template-columns: repeat(3, 1fr); padding: 3px; border: 1px solid #cfd7e3; border-radius: 7px; background: #f7f9fc; }
.segment__btn { min-height: 38px; padding: 0 6px; border: 0; border-radius: 5px; background: transparent; color: #66758a; cursor: pointer; font-size: 13px; white-space: nowrap; }
.segment__btn.active { background: #fff; box-shadow: 0 2px 8px rgba(39, 57, 82, 0.12); font-weight: 650; }
.segment__btn--pass.active { color: #12805c; }
.segment__btn--reject.active { color: var(--danger); }
.segment__btn--back.active { color: #ad5a06; }
.segment--single { grid-template-columns: 1fr; }
.hint { margin: 10px 0 0; color: var(--muted); font-size: 13px; line-height: 1.6; }
.hint--warn { padding: 8px 12px; color: #9a520b; background: #fff8ed; border: 1px solid #f1d6ae; border-radius: 6px; }

@media (max-width: 560px) {
  .panel { padding: 16px; }
  .panel__filters { grid-template-columns: 1fr; }
  .card { padding: 12px 14px; }
  .card__actions .button { flex: 1 1 0; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
