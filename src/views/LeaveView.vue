<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content leave-page" :class="{ 'leave-page--form': view === 'form' }">
      <section class="overview surface">
        <div class="overview__main">
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>{{ view === 'list' ? '请假' : form.id ? '编辑请假' : '新增请假' }}</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
        <button v-if="view === 'form'" class="button button--secondary button--small overview__back" type="button" @click="backToList">
          <ArrowLeft :size="16" />
          返回
        </button>
      </section>

      <!-- 列表 -->
      <template v-if="view === 'list'">
        <div class="sub-tabs">
          <button
            v-for="item in TABS"
            :key="item.key"
            type="button"
            :class="{ active: tab === item.key }"
            @click="tab = item.key"
          >
            {{ item.label }}<span class="sub-tabs__badge">{{ countOf(item.key) }}</span>
          </button>
        </div>

        <section class="surface list">
          <div class="list-head">
            <h2>我的请假</h2>
            <button class="button button--secondary button--small" type="button" :disabled="loading" @click="load">
              <LoadingSpinner v-if="loading" :size="14" />
              <RefreshCw v-else :size="14" />
              刷新
            </button>
          </div>
          <div v-if="loading" class="loading-panel loading-panel--short">
            <LoadingSpinner :size="24" />
            <span>正在加载请假记录</span>
          </div>
          <div v-else-if="loadFailed" class="list-empty">
            <p>请假记录加载失败</p>
            <button class="button button--secondary button--small" type="button" @click="load">重试</button>
          </div>
          <div v-else-if="!leaves.length" class="list-empty">
            <FileClock :size="28" />
            <p>还没有请假记录</p>
            <p class="list-empty__tip">{{ relations.length ? '点击下方「新增请假」发起申请' : '需先在「申请」中完成实习申请并审核通过，才能请假' }}</p>
          </div>
          <div v-else-if="filteredLeaves.length" class="card-list">
            <article v-for="leave in filteredLeaves" :key="leave.id" class="card">
              <div class="card__main">
                <strong>{{ leave.relationLabel }}</strong>
                <span class="status-tag" :class="`status-tag--${auditStatusClass(leave.status)}`">{{ auditStatusText(leave.status) }}</span>
              </div>
              <p class="card__time">
                {{ formatDateTime(leave.startTime) }} → {{ formatDateTime(leave.endTime) }}
                <template v-if="leave.duration"> · {{ leave.duration }}</template>
              </p>
              <p class="card__meta card__meta--clamp">{{ leave.remarks }}</p>
              <p v-if="leave.backReason" class="card__meta card__meta--reject">退回原因：{{ leave.backReason }}</p>
              <p v-else-if="leave.rejectReason" class="card__meta card__meta--reject">不通过原因：{{ leave.rejectReason }}</p>
              <div class="card__actions">
                <button
                  v-if="leave.canRollback"
                  class="button button--secondary button--small"
                  type="button"
                  :disabled="acting"
                  @click="askRollback(leave)"
                >退回重填</button>
                <template v-else>
                  <button
                    v-if="leave.canEdit"
                    class="button button--secondary button--small"
                    type="button"
                    :disabled="acting"
                    @click="openEdit(leave)"
                  >编辑</button>
                  <button
                    v-if="leave.canDelete"
                    class="button button--danger button--small"
                    type="button"
                    :disabled="acting"
                    @click="askDelete(leave)"
                  >删除</button>
                  <button
                    v-if="leave.canSubmit"
                    class="button button--primary button--small"
                    type="button"
                    :disabled="acting"
                    @click="askSubmit(leave)"
                  >提交</button>
                </template>
                <button
                  v-if="leave.flows.length"
                  class="button button--secondary button--small"
                  type="button"
                  @click="openProgress(leave)"
                >进度</button>
              </div>
            </article>
          </div>
          <div v-else class="list-empty">
            <p>该状态下没有请假记录</p>
          </div>
        </section>
      </template>

      <!-- 新增 / 编辑表单 -->
      <form v-else class="surface form" novalidate @submit.prevent="submitForm(false)">
        <label class="field">
          <span class="field__label">关联实习<i>*</i></span>
          <select v-model="form.stuInternshipId" class="select" required>
            <option value="" disabled>请选择关联实习</option>
            <option v-for="rel in relations" :key="rel.key" :value="rel.value">{{ rel.label }}</option>
          </select>
        </label>
        <div class="field-grid">
          <label class="field">
            <span class="field__label">开始时间<i>*</i></span>
            <input v-model="form.start" class="select" type="datetime-local" required>
          </label>
          <label class="field">
            <span class="field__label">结束时间<i>*</i></span>
            <input v-model="form.end" class="select" type="datetime-local" :min="form.start" required>
          </label>
        </div>
        <p v-if="formDuration" class="hint">请假时长：{{ formDuration }}</p>
        <label class="field">
          <span class="field__label">请假原因<i>*</i></span>
          <textarea v-model="form.remarks" class="select textarea" rows="4" maxlength="500" placeholder="请填写请假原因" required></textarea>
          <span class="field__count">{{ form.remarks.length }}/500</span>
        </label>
        <p v-if="processHint" class="hint" :class="{ 'hint--warn': !currentLeaveProcess }">{{ processHint }}</p>
      </form>
    </main>

    <!-- 吸底操作栏 -->
    <div v-if="view === 'list'" class="action-bar">
      <div class="action-bar__status">
        <CalendarClock :size="15" />
        <span>{{ relations.length ? `可请假实习 ${relations.length} 项` : '暂无可请假实习' }}</span>
      </div>
      <button class="button button--primary action-bar__main" type="button" :disabled="!relations.length" @click="openCreate">
        <Plus :size="16" />
        新增请假
      </button>
    </div>
    <div v-else class="action-bar">
      <button class="button button--secondary action-bar__half" type="button" :disabled="saving || !currentLeaveProcess" @click="submitForm(false)">
        {{ form.id ? '保存修改' : '仅保存' }}
      </button>
      <button class="button button--primary action-bar__half action-bar__half--main" type="button" :disabled="saving || !currentLeaveProcess" @click="submitForm(true)">
        <LoadingSpinner v-if="saving" :size="16" />
        保存并提交
      </button>
    </div>

    <!-- 审核进度 -->
    <div v-if="progressVisible" class="dialog-backdrop" @click.self="progressVisible = false">
      <div class="dialog surface">
        <h2>审核进度</h2>
        <div class="detail-grid">
          <div class="detail-row"><span>关联实习</span><b>{{ progressLeave?.relationLabel }}</b></div>
          <div class="detail-row"><span>请假时间</span><b>{{ formatDateTime(progressLeave?.startTime) }} → {{ formatDateTime(progressLeave?.endTime) }}</b></div>
          <div class="detail-row detail-row--block"><span>请假原因</span><b>{{ progressLeave?.remarks || '—' }}</b></div>
        </div>
        <AuditFlowTimeline :flows="progressLeave?.flows || []" :process="processFor(progressLeave)" class="dialog__flow" />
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
          <button class="button button--secondary" type="button" :disabled="acting" @click="confirm = null">取消</button>
          <button class="button" :class="confirm.danger ? 'button--danger' : 'button--primary'" type="button" :disabled="acting" @click="confirm.action">
            <LoadingSpinner v-if="acting" :size="16" />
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
import { ArrowLeft, CalendarClock, FileClock, Plus, RefreshCw } from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import AuditFlowTimeline from '@/components/AuditFlowTimeline.vue'
import {
  deleteLeave,
  deleteNodes,
  editOneNode,
  getSomeRecordsView,
  queryEncrypted,
  saveLeave,
  submitLeaveAudit
} from '@/services/api'
import { AUDIT_STATUS, SEARCH_OPERATOR, VERIFY_LEVEL } from '@/services/constants'
import { useNotifier } from '@/services/notifier'
import { loadApprovedRelations, normalizeList } from '@/services/relations'
import { getStoredStudent } from '@/services/storage'
import {
  auditStatusClass,
  auditStatusText,
  durationText,
  formatDateTime,
  groupFlows,
  isLeaveProcess,
  isProcessOpen,
  toApiDateTime,
  toDatetimeLocalValue
} from '@/services/verify'

const { showToast } = useNotifier()

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待提交' },
  { key: 'approved', label: '已通过' }
]

const student = ref(getStoredStudent() || {})
const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})

const view = ref('list') // list / form
const tab = ref('all')
const loading = ref(false)
const loadFailed = ref(false)
const acting = ref(false)
const saving = ref(false)
const confirm = ref(null)

/** 已审核通过的实习记录（校外 rel_stu_internship_post / 校内 rel_title_student），作为请假单的 stuInternshipId */
const relations = ref([])
/** 各项目的请假流程配置（internshipId → ViewRelProcessInternship 行） */
const leaveProcessByInternship = reactive(new Map())
const leaves = ref([])

const progressVisible = ref(false)
const progressLeave = ref(null)

const form = reactive({ id: null, stuInternshipId: '', start: '', end: '', remarks: '' })

// ── 字段解析：视图字段名存在蛇形/驼峰两种，与 PC 端保持一致 ──
const num = (v) => {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) ? null : n
}
const pick = (row, ...keys) => {
  for (const key of keys) {
    if (row?.[key] != null && row[key] !== '') return row[key]
  }
  return null
}

/** 已审核通过且项目未被退回修改的实习记录：校外岗位 / 校内题目（请假单的 stuInternshipId）。 */
async function loadRelations() {
  relations.value = await loadApprovedRelations(student.value?.id)
  // 预取各项目的请假流程配置（保存时需要带上审核配置）
  await Promise.all([...new Set(relations.value.map((item) => item.internshipId))].map(loadLeaveProcess))
}

async function loadLeaveProcess(internshipId) {
  const key = String(internshipId)
  if (leaveProcessByInternship.has(key)) return
  let process = null
  try {
    const rows = normalizeList(await getSomeRecordsView('ViewRelProcessInternship', { internshipId, page: 1, size: 100 }))
    process = rows.find(isLeaveProcess) || null
  } catch {
    process = null
  }
  leaveProcessByInternship.set(key, process)
}

/** 我的请假：业务行 + 审核行（按 verifyProcessId 升序），最新一行决定当前状态。 */
async function load() {
  const studentId = student.value?.id
  if (!studentId) return
  loading.value = true
  loadFailed.value = false
  try {
    await loadRelations()
    const rows = normalizeList(await getSomeRecordsView('ViewLeaveUniversalDetails',
      { studentId, sort: 'leaveId', order: 'DESC', page: 1, size: 200 }))
    const leaveIds = [...new Set(rows.map((row) => num(row.leaveId)).filter(Boolean))]
    const flowMap = leaveIds.length
      ? groupFlows(normalizeList(await queryEncrypted(
        'ViewLeaveAuditFlow',
        { leaveId: leaveIds.join(',') },
        { leaveId: SEARCH_OPERATOR.IN },
        { sort: 'verifyProcessId', order: 'ASC', size: 1000 }
      )))
      : new Map()
    leaves.value = rows.map((row) => buildLeave(row, flowMap.get(num(row.leaveId)) || []))
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载请假记录失败', 'error')
  } finally {
    loading.value = false
  }
}

function relationModeOf(leave) {
  const table = String(leave?.relationTable || '')
  if (/title/i.test(table)) return 'INTERNAL'
  if (/post/i.test(table)) return 'EXTERNAL'
  return String(leave?.internshipMode || '').toUpperCase() === 'INTERNAL' ? 'INTERNAL' : 'EXTERNAL'
}

function relationOf(leave) {
  if (!leave) return null
  const mode = relationModeOf(leave)
  return relations.value.find((item) => item.mode === mode && String(item.value) === String(leave.stuInternshipId)) || null
}

function buildLeave(row, flows) {
  const latest = flows[flows.length - 1] || null
  const status = latest ? num(latest.isAudit) : AUDIT_STATUS.SAVE
  const lastBack = [...flows].reverse().find((item) => num(item.isAudit) === AUDIT_STATUS.BACK)
  const relation = relationOf(row)
  const mode = relationModeOf(row)
  return {
    ...row,
    id: num(row.leaveId),
    flows,
    latest,
    status,
    relationLabel: relation?.label || (mode === 'INTERNAL' ? '校内实习' : '校外实习'),
    duration: durationText(row.startTime, row.endTime),
    // 退回后后端会新建一条「待提交」行，最新状态是待提交，退回原因取最近一条退回记录
    backReason: status === AUDIT_STATUS.SAVE && lastBack ? lastBack.reason || '' : '',
    rejectReason: status === AUDIT_STATUS.NOTPASS ? String(latest?.reason || '') : '',
    canEdit: status == null || status === AUDIT_STATUS.SAVE || status === AUDIT_STATUS.BACK,
    canDelete: status === AUDIT_STATUS.SAVE,
    canSubmit: status === AUDIT_STATUS.SAVE || status === AUDIT_STATUS.BACK,
    // 免审核流程提交后系统自动通过，允许退回重新编辑（与 PC 端一致）
    canRollback: status === AUDIT_STATUS.PASS && num(latest?.verifyTypeId) === VERIFY_LEVEL.NO_VERIFY
  }
}

const filteredLeaves = computed(() => {
  if (tab.value === 'pending') return leaves.value.filter((leave) => leave.status === AUDIT_STATUS.SAVE || leave.status === AUDIT_STATUS.BACK)
  if (tab.value === 'approved') return leaves.value.filter((leave) => leave.status === AUDIT_STATUS.PASS)
  return leaves.value
})

function countOf(key) {
  if (key === 'pending') return leaves.value.filter((leave) => leave.status === AUDIT_STATUS.SAVE || leave.status === AUDIT_STATUS.BACK).length
  if (key === 'approved') return leaves.value.filter((leave) => leave.status === AUDIT_STATUS.PASS).length
  return leaves.value.length
}

// ── 表单 ──
const selectedRelation = computed(() => relations.value.find((item) => String(item.value) === String(form.stuInternshipId)) || null)
const currentLeaveProcess = computed(() => leaveProcessByInternship.get(String(selectedRelation.value?.internshipId)) || null)
const formDuration = computed(() => durationText(form.start, form.end))
const processHint = computed(() => {
  if (!selectedRelation.value) return relations.value.length ? '请先选择关联实习' : ''
  const process = currentLeaveProcess.value
  if (!process) return '该项目未配置请假流程，暂不能提交请假，请联系管理员'
  if (!process.startTime && !process.endTime) return ''
  const open = isProcessOpen(process)
  return `请假流程开放时间：${formatDateTime(process.startTime)} 至 ${formatDateTime(process.endTime)}${open ? '' : '（当前不在开放期内）'}`
})

function processFor(leave) {
  const relation = relationOf(leave)
  return relation ? leaveProcessByInternship.get(String(relation.internshipId)) || null : null
}

function resetForm() {
  form.id = null
  form.stuInternshipId = ''
  form.start = ''
  form.end = ''
  form.remarks = ''
}

function openCreate() {
  resetForm()
  // 只有一条可请假实习时默认选中
  if (relations.value.length === 1) form.stuInternshipId = relations.value[0].value
  view.value = 'form'
}

function openEdit(leave) {
  const relation = relationOf(leave)
  if (!relation) return showToast('该请假单关联的实习记录已不在可请假范围，无法编辑', 'error')
  resetForm()
  form.id = leave.id
  form.stuInternshipId = relation.value
  form.start = toDatetimeLocalValue(leave.startTime)
  form.end = toDatetimeLocalValue(leave.endTime)
  form.remarks = String(leave.remarks || '')
  view.value = 'form'
}

function backToList() {
  view.value = 'list'
}

function validateForm() {
  if (!selectedRelation.value) return '请选择关联实习'
  if (!form.start || !form.end) return '请选择请假时间'
  if (toApiDateTime(form.end) <= toApiDateTime(form.start)) return '结束时间需晚于开始时间'
  if (!form.remarks.trim()) return '请填写请假原因'
  return ''
}

/** 审核配置优先取项目当前的请假流程；流程被删改过则回退到请假单上原有的级别配置。 */
function verifyPayloadFromProcess(process) {
  if (!process) return null
  return {
    verifyTypeId: Number(pick(process, 'verifyTypeId') ?? VERIFY_LEVEL.NO_VERIFY),
    verifyFirstRoleId: Number(process.verifyFirstRoleId || 0),
    verifySecondRoleId: Number(process.verifySecondRoleId || 0),
    verifyThirdRoleId: Number(process.verifyThirdRoleId || 0),
    verifyFourthRoleId: Number(process.verifyFourthRoleId || 0),
    verifyFifthRoleId: Number(process.verifyFifthRoleId || 0)
  }
}

function verifyPayloadFromLeave(leave) {
  const verifyTypeId = num(leave?.latest?.verifyTypeId)
  if (verifyTypeId == null) return null
  return {
    verifyTypeId,
    verifyFirstRoleId: 0,
    verifySecondRoleId: 0,
    verifyThirdRoleId: 0,
    verifyFourthRoleId: 0,
    verifyFifthRoleId: 0
  }
}

async function persistLeave() {
  const error = validateForm()
  if (error) throw new Error(error)
  const editing = leaves.value.find((leave) => leave.id === form.id) || null
  const verifyPayload = verifyPayloadFromProcess(currentLeaveProcess.value) || verifyPayloadFromLeave(editing)
  if (!verifyPayload) throw new Error('无法获取关联项目下的请假审核流程配置，请联系管理员或稍后再试')
  const saved = await saveLeave({
    ...(form.id ? { id: form.id } : {}),
    stuInternshipId: Number(form.stuInternshipId),
    startTime: toApiDateTime(form.start),
    endTime: toApiDateTime(form.end),
    remarks: form.remarks.trim(),
    ...verifyPayload
  })
  const savedId = num(saved?.id)
  if (savedId) form.id = savedId
  return savedId || form.id
}

/** @param {boolean} andSubmit 保存后是否直接提交审核 */
async function submitForm(andSubmit) {
  if (saving.value || !currentLeaveProcess.value) return
  saving.value = true
  try {
    const leaveId = await persistLeave()
    if (!andSubmit) {
      showToast('保存成功', 'success')
      view.value = 'list'
      await load()
      return
    }
    if (!leaveId) {
      showToast('保存成功，但未获取到请假单 ID，暂时无法提交', 'error')
      view.value = 'list'
      await load()
      return
    }
    try {
      await submitLeaveAudit(leaveId)
    } catch (error) {
      showToast(`已保存，但提交失败：${error.message || '请稍后在列表中重试'}`, 'error', 3600)
      view.value = 'list'
      await load()
      return
    }
    const noVerify = Number(currentLeaveProcess.value?.verifyTypeId) === VERIFY_LEVEL.NO_VERIFY
    showToast(noVerify ? '已提交，当前项目无需审核，已自动通过' : '已提交，等待老师审核', 'success')
    view.value = 'list'
    await load()
  } catch (error) {
    showToast(error.message || '保存失败', 'error')
  } finally {
    saving.value = false
  }
}

// ── 列表操作 ──
async function runConfirm(action) {
  acting.value = true
  try {
    await action()
  } catch (error) {
    showToast(error.message || '操作失败', 'error')
  } finally {
    acting.value = false
  }
}

function askSubmit(leave) {
  const noVerify = num(leave.latest?.verifyTypeId) === VERIFY_LEVEL.NO_VERIFY
  confirm.value = {
    title: '确认提交',
    message: noVerify
      ? '当前项目无需审核，提交后将自动通过。确定提交这条请假吗？'
      : '提交后等待老师审核，审核期间不能修改。确定提交这条请假吗？',
    okText: '确定提交',
    action: () => runConfirm(async () => {
      await submitLeaveAudit(leave.id)
      confirm.value = null
      showToast(noVerify ? '已提交，已自动通过' : '已提交，等待老师审核', 'success')
      await load()
    })
  }
}

function askDelete(leave) {
  confirm.value = {
    title: '确认删除',
    message: `删除 ${formatDateTime(leave.startTime)} 至 ${formatDateTime(leave.endTime)} 的请假单？删除后不可恢复。`,
    okText: '确定删除',
    danger: true,
    action: () => runConfirm(async () => {
      // 先清掉该请假单的审核流程记录，再删请假单（与 PC 端 handleDeleteClick 一致）
      const verifyIds = leave.flows.map((row) => num(row.verifyProcessId) ?? num(row.id)).filter(Boolean)
      if (verifyIds.length) await deleteNodes('MainVerifyProcess', verifyIds)
      await deleteLeave(leave.id)
      confirm.value = null
      showToast('已删除', 'success')
      await load()
    })
  }
}

function askRollback(leave) {
  confirm.value = {
    title: '退回重填',
    message: '该记录为自动通过，是否退回以重新编辑？',
    okText: '退回',
    danger: true,
    action: () => runConfirm(async () => {
      const verifyProcessId = num(leave.latest?.verifyProcessId) ?? num(leave.latest?.id)
      if (!verifyProcessId) throw new Error('未找到审核流程记录，无法退回')
      await editOneNode('MainVerifyProcess', { id: verifyProcessId, isAudit: AUDIT_STATUS.SAVE })
      confirm.value = null
      showToast('已退回，可以修改后重新提交', 'success')
      await load()
    })
  }
}

function openProgress(leave) {
  progressLeave.value = leave
  progressVisible.value = true
}

onMounted(load)
</script>

<style scoped>
.leave-page { position: relative; }

.overview { display: flex; padding: 24px 28px; align-items: center; justify-content: space-between; gap: 12px; }
.overview__eyebrow { color: var(--primary); font-size: 13px; font-weight: 650; }
.overview h1 { margin-top: 7px; font-size: 24px; }
.overview__student { margin-top: 8px; color: var(--muted); font-size: 14px; }
.overview__back { flex: 0 0 auto; }

.list { padding: 22px; margin-top: 16px; }
.list-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.list-head h2 { font-size: 17px; }

.card-list { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
.card { padding: 14px 16px; border: 1px solid var(--line); border-radius: 8px; background: #fafbfd; }
.card__main { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.card__main strong { min-width: 0; font-size: 15px; line-height: 1.4; word-break: break-all; }
.card__time { margin: 6px 0 0; color: #38465a; font-size: 13px; line-height: 1.5; }
.card__meta { margin: 6px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
.card__meta--clamp { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.card__meta--reject { padding: 8px 10px; color: #9a520b; background: #fff8ed; border-radius: 6px; }
.card__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 12px; }

.status-tag { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }

.sub-tabs {
  position: sticky;
  top: 68px;
  z-index: 20;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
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

/* 表单 */
.form { padding: 22px; }
.field { position: relative; display: flex; flex-direction: column; gap: 6px; margin-top: 16px; }
.field:first-child { margin-top: 0; }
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
.textarea { min-height: 112px; resize: vertical; line-height: 1.5; }
.field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.hint { margin: 10px 0 0; color: var(--muted); font-size: 13px; line-height: 1.6; }
.hint--warn { padding: 8px 12px; color: #9a520b; background: #fff8ed; border: 1px solid #f1d6ae; border-radius: 6px; }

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
.action-bar__status { display: flex; min-width: 0; flex: 1 1 0; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; }
.action-bar__status span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.action-bar__main { flex: 0 0 auto; min-width: 132px; white-space: nowrap; }
.action-bar__half { flex: 1 1 0; min-height: 44px; white-space: nowrap; }
.action-bar__half--main { flex: 1.3 1 0; }
.leave-page--form { padding-bottom: calc(132px + env(safe-area-inset-bottom)); }

/* 弹窗 */
.dialog-backdrop { position: fixed; z-index: 60; inset: 0; display: flex; padding: 20px; align-items: center; justify-content: center; background: rgba(15, 30, 52, 0.45); }
.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; }
.dialog h2 { font-size: 17px; }
.dialog--confirm { width: min(400px, 100%); }
.dialog--confirm .dialog__actions button { flex: 1 1 0; }
.dialog__summary { margin-top: 8px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.dialog__summary--pre { white-space: pre-line; }
.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }
.dialog__flow { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--line); }

.detail-grid { display: flex; flex-direction: column; margin-top: 12px; gap: 10px; font-size: 13px; text-align: left; }
.detail-row { display: grid; grid-template-columns: 72px 1fr; align-items: start; gap: 0 14px; }
.detail-row span { color: var(--muted); line-height: 1.6; }
.detail-row b { color: #27394f; font-weight: 600; word-break: break-all; }
.detail-row--block { grid-column: 1 / -1; }
.detail-row--block b { display: block; margin-top: 6px; white-space: pre-wrap; line-height: 1.6; }

@media (max-width: 560px) {
  .overview, .list, .form { padding: 16px; }
  .overview h1 { font-size: 21px; }
  .card { padding: 12px 14px; }
  .card__actions .button { flex: 1 1 0; }
  .field-grid { grid-template-columns: 1fr; gap: 0; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
