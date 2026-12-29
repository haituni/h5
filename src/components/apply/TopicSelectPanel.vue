<template>
  <div class="apply-panel">
    <div class="panel-tabs">
      <button type="button" :class="{ active: tab === 'available' }" @click="tab = 'available'">可选题目</button>
      <button type="button" :class="{ active: tab === 'selected' }" @click="tab = 'selected'">
        已选<span class="panel-tabs__badge">{{ selectedTopics.length }}</span>
      </button>
    </div>

    <section class="surface apply-panel__rules">
      <p class="apply-panel__rule">
        <Info :size="15" />
        <span>先选 1~3 个候选题目，再在「已选」中提交；老师审核通过的即成为最终题目，之后不能再选候选。</span>
      </p>
      <p v-if="hasFinalTopic" class="hint hint--warn">已有最终确认题目，不能再选择候选</p>
    </section>

    <!-- 可选题目 -->
    <section v-if="tab === 'available'" class="surface apply-panel__list">
      <div class="list-head">
        <h2>可选题目</h2>
        <span>{{ availableTopics.length }} 个</span>
      </div>
      <div v-if="loading" class="loading-panel loading-panel--short">
        <LoadingSpinner :size="24" />
        <span>正在加载题目</span>
      </div>
      <div v-else-if="loadFailed" class="list-empty">
        <p>题目加载失败</p>
        <button class="button button--secondary button--small" type="button" @click="load">重试</button>
      </div>
      <div v-else-if="availableTopics.length" class="card-list">
        <article v-for="topic in availableTopics" :key="topic._topicId" class="card">
          <div class="card__main">
            <strong>{{ topic.name }}</strong>
          </div>
          <p v-if="topic.remarks" class="card__meta card__meta--clamp">{{ topic.remarks }}</p>
          <p class="card__meta card__meta--muted">申报教师：{{ topic.teacherName || '—' }}</p>
          <div class="card__actions">
            <button class="button button--secondary button--small" type="button" @click="openDetail(topic)">详情</button>
            <button class="button button--primary button--small" type="button" :disabled="!canSelect(topic)" @click="askSelect(topic)">选择</button>
          </div>
        </article>
      </div>
      <div v-else class="list-empty">
        <BookOpen :size="28" />
        <p>{{ hasFinalTopic ? '已有最终题目，无需再选' : '当前项目暂无可选题目' }}</p>
      </div>
    </section>

    <!-- 已选题目 -->
    <section v-else class="surface apply-panel__list">
      <div class="list-head">
        <h2>已选题目</h2>
        <button class="button button--secondary button--small" type="button" :disabled="loading" @click="load">
          <LoadingSpinner v-if="loading" :size="14" />
          <RefreshCw v-else :size="14" />
          刷新
        </button>
      </div>
      <div v-if="loading" class="loading-panel loading-panel--short">
        <LoadingSpinner :size="24" />
        <span>正在加载</span>
      </div>
      <div v-else-if="selectedTopics.length" class="card-list">
        <article v-for="topic in selectedTopics" :key="topic._key" class="card">
          <div class="card__main">
            <strong>{{ topic.name || topic.titleName }}</strong>
            <span class="status-tag" :class="`status-tag--${statusClass(topic.isAudit)}`">{{ statusText(topic.isAudit) }}</span>
          </div>
          <p class="card__meta card__meta--muted">
            申报教师：{{ topic.teacherName || '—' }}
            <template v-if="topic.isFinal"> · <b class="card__final">最终题目</b></template>
          </p>
          <p v-if="Number(topic.isAudit) === AUDIT_STATUS.NOTPASS && topic.topicReasons" class="card__meta card__meta--reject">
            不通过原因：{{ topic.topicReasons }}
          </p>
          <p v-else-if="Number(topic.isAudit) === AUDIT_STATUS.BACK && topic.topicReasons" class="card__meta card__meta--reject">
            退回原因：{{ topic.topicReasons }}
          </p>
          <div class="card__actions">
            <button
              v-if="canSubmit(topic)"
              class="button button--primary button--small"
              type="button"
              :disabled="acting"
              @click="askSubmit(topic)"
            >提交</button>
            <button
              v-if="canCancel(topic)"
              class="button button--secondary button--small"
              type="button"
              :disabled="acting"
              @click="askCancel(topic)"
            >取消选题</button>
            <button
              v-if="Number(topic.isAudit) === AUDIT_STATUS.NOTPASS"
              class="button button--danger button--small"
              type="button"
              :disabled="acting"
              @click="askAcknowledge(topic)"
            >确认并删除</button>
          </div>
        </article>
      </div>
      <div v-else class="list-empty">
        <ClipboardList :size="28" />
        <p>还没有选择题目，可到「可选题目」中选择</p>
      </div>
    </section>

    <!-- 题目详情 -->
    <div v-if="detailVisible" class="dialog-backdrop" @click.self="detailVisible = false">
      <div class="dialog surface dialog--wide">
        <h2>题目详情</h2>
        <div class="detail-grid">
          <div class="detail-row"><span>题目名称</span><b>{{ detail?.name || '—' }}</b></div>
          <div class="detail-row"><span>申报教师</span><b>{{ detail?.teacherName || '—' }}</b></div>
          <div class="detail-row"><span>所属项目</span><b>{{ project.internshipName }}</b></div>
          <div class="detail-row detail-row--block"><span>题目说明</span><b>{{ detail?.remarks || '暂无说明' }}</b></div>
        </div>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="detailVisible = false">关闭</button>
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
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { BookOpen, ClipboardList, Info, RefreshCw } from '@lucide/vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import { useNotifier } from '@/services/notifier'
import {
  acknowledgeRejectedTitleSelection,
  auditProcess,
  deleteNodes,
  editOneNode,
  getLatestRejectedTitleSelection,
  getSomeRecordsView
} from '@/services/api'
import { AUDIT_STATUS, AUDIT_STATUS_NAME, VERIFY_LEVEL } from '@/services/constants'

const props = defineProps({
  /** { internshipId, internshipName, verifyTypeId? } —— verifyTypeId 用于判断无需审核流程 */
  project: { type: Object, required: true },
  student: { type: Object, required: true }
})
const emit = defineEmits(['changed'])

const { showToast } = useNotifier()

const tab = ref('available')
const loading = ref(false)
const loadFailed = ref(false)
const acting = ref(false)
const detailVisible = ref(false)
const detail = ref(null)
const confirm = ref(null)

/** 可选题目原始列表（ViewRelTitleTeacherStudent，已审核通过且不限选） */
const rawTopics = ref([])
/** 已选题目：候选（含审核流）+ 最终师生关系，合并去重 */
const selectedTopics = ref([])

const SELECTED_STATUSES = [AUDIT_STATUS.SAVE, AUDIT_STATUS.SUBMIT, AUDIT_STATUS.PASS, AUDIT_STATUS.BACK, AUDIT_STATUS.NOTPASS]

// ── 字段解析：视图字段名存在蛇形/驼峰两种，与 PC 端 StuSelectTopic 保持一致 ──
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0 }
const pick = (row, ...keys) => { for (const k of keys) { if (row?.[k] != null && row[k] !== '') return row[k] } return null }
const auditOf = (row) => { const raw = pick(row, 'isAudit', 'is_audit'); return raw == null ? null : Number(raw) }
const topicIdOf = (row) => num(pick(row, 'titleId', 'title_id', 'relTitleTeacherId', 'rel_title_teacher_id', 'topicId', 'topic_id', 'ID', 'id'))
const relationIdOf = (row) => num(pick(row, 'relationId', 'relation_id', 'relTitleStudentId', 'rel_title_student_id', 'titleStudentId', 'title_student_id'))
const verifyProcessIdOf = (row) => num(pick(row, 'verifyProcessId', 'verify_process_id', 'mainVerifyProcessId', 'main_verify_process_id', 'mvpId', 'mvp_id'))

function isFinal(row) {
  const audit = auditOf(row)
  if (audit === AUDIT_STATUS.PASS) return true
  if (SELECTED_STATUSES.includes(audit)) return false
  return Number(pick(row, 'isFinal', 'is_final')) === 1 || pick(row, 'isAllVerified', 'is_all_verified') === true
}

function normalizeSelected(row) {
  return {
    ...row,
    _key: relationIdOf(row) ? `rel:${relationIdOf(row)}` : `title:${topicIdOf(row)}`,
    _topicId: topicIdOf(row),
    _relationId: relationIdOf(row),
    _verifyProcessId: verifyProcessIdOf(row),
    isAudit: auditOf(row),
    isFinal: isFinal(row),
    name: pick(row, 'name', 'titleName', 'title_name') || '未命名题目',
    teacherName: pick(row, 'teacherName', 'teacher_name'),
    topicReasons: pick(row, 'topicReasons', 'topic_reasons', 'reason') || ''
  }
}

/** 题目已被他人最终占用（ViewRelTitleTeacherStudent 行上带学生信息即已占） */
function isOccupied(row) {
  if (num(pick(row, 'isFinal', 'is_final')) === 1) return true
  if (num(pick(row, 'stuId', 'stu_id')) > 0) return true
  if (num(pick(row, 'relTitleStudentId', 'rel_title_student_id', 'titleStudentId', 'title_student_id')) > 0) return true
  const studentName = pick(row, 'studentName', 'student_name')
  return !!studentName && studentName !== '--'
}

const hasFinalTopic = computed(() => selectedTopics.value.some((t) => t.isFinal))
const selectedTopicIds = computed(() => new Set(selectedTopics.value.map((t) => String(t._topicId)).filter((id) => id !== '0')))

const canSelect = (topic) => !hasFinalTopic.value && !acting.value
const canSubmit = (topic) => { const a = auditOf(topic); return !topic.isFinal && (a === AUDIT_STATUS.SAVE || a === AUDIT_STATUS.BACK) }
const canCancel = (topic) => { const a = auditOf(topic); return !topic.isFinal && (a === AUDIT_STATUS.SAVE || a === AUDIT_STATUS.BACK) }

function statusText(isAudit) {
  return AUDIT_STATUS_NAME[Number(isAudit)] || (Number(isAudit) === AUDIT_STATUS.NOTPASS ? '审核不通过' : '—')
}

function statusClass(isAudit) {
  const code = Number(isAudit)
  if (code === AUDIT_STATUS.PASS) return 'ok'
  if (code === AUDIT_STATUS.NOTPASS) return 'bad'
  return 'warn'
}

function normalizeList(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.content)) return data.content
  if (Array.isArray(data?.records)) return data.records
  return []
}

async function load() {
  const { internshipId } = props.project
  const stuId = props.student?.id
  if (!internshipId || !stuId) return
  loading.value = true
  loadFailed.value = false
  try {
    const [available, candidates, finals] = await Promise.all([
      getSomeRecordsView('ViewRelTitleTeacherStudent',
        { internshipId, isAudit: AUDIT_STATUS.PASS, isLimit: 0, isDeleted: 0, page: 1, size: 200 }),
      getSomeRecordsView('ViewVerifyProcessRelTitleStudentMerge',
        { internshipId, stuId, stu_id: stuId, page: 1, size: 100, sort: 'vpUpdateTime', order: 'DESC' }),
      getSomeRecordsView('ViewRelTitleTeacherStudent',
        { internshipId, stuId, stu_id: stuId, page: 1, size: 50, sort: 'id', order: 'DESC' })
    ])
    rawTopics.value = normalizeList(available).map((row) => ({ ...row, _topicId: topicIdOf(row) }))
    // 合并：候选行先入，最终关系行覆盖（候选已显示非最终审核态时不覆盖）
    const map = new Map()
    for (const row of normalizeList(candidates)) {
      const n = normalizeSelected(row)
      map.set(n._key, n)
    }
    for (const row of normalizeList(finals)) {
      const n = normalizeSelected({ ...row, isAudit: AUDIT_STATUS.PASS, isFinal: 1 })
      const existing = [...map.values()].find((t) => t._topicId && t._topicId === n._topicId) || map.get(n._key)
      if (existing && !existing.isFinal && SELECTED_STATUSES.includes(existing.isAudit) && existing.isAudit !== AUDIT_STATUS.PASS) continue
      map.set(existing?._key || n._key, { ...existing, ...n })
    }
    selectedTopics.value = [...map.values()]
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载题目失败', 'error')
  } finally {
    loading.value = false
  }
}

/** 可选 = 通过且不限选 − 已被占用 − 已选；已有最终题目则锁定 */
const availableTopics = computed(() => {
  if (hasFinalTopic.value) return []
  return rawTopics.value.filter((row) => !isOccupied(row) && !selectedTopicIds.value.has(String(row._topicId)))
})

function openDetail(topic) {
  detail.value = topic
  detailVisible.value = true
}

function askSelect(topic) {
  if (hasFinalTopic.value) return showToast('你已有最终确认题目，不能继续选择候选', 'error')
  if (selectedTopicIds.value.has(String(topic._topicId))) return showToast('你已选择过该题目，请勿重复选择', 'error')
  confirm.value = {
    title: '确认选择',
    message: `确定选择题目「${topic.name}」吗？`,
    okText: '确定',
    action: async () => {
      acting.value = true
      try {
        await editOneNode('RelTitleStudent', { stuId: props.student.id, titleId: topic._topicId, topicReasons: '' })
        confirm.value = null
        showToast('选择成功，可继续选择或到「已选」中提交', 'success')
        await load()
        emit('changed')
      } catch (error) {
        confirm.value = null
        showToast(error.message || '选择失败', 'error')
      } finally {
        acting.value = false
      }
    }
  }
}

function askSubmit(topic) {
  const noVerify = Number(props.project.verifyTypeId) === VERIFY_LEVEL.NO_VERIFY
  confirm.value = {
    title: '确认提交',
    message: noVerify
      ? `当前项目无需审核，提交「${topic.name}」后将直接成为最终题目，且不能再选其他题目。确定提交吗？`
      : `确定提交「${topic.name}」吗？提交后等待老师审核。`,
    okText: '确定提交',
    action: async () => {
      acting.value = true
      try {
        await auditProcess({ id: topic._verifyProcessId, isAudit: AUDIT_STATUS.SUBMIT })
        confirm.value = null
        showToast('已提交', 'success')
        await load()
        emit('changed')
      } catch (error) {
        confirm.value = null
        showToast(error.message || '提交失败', 'error')
      } finally {
        acting.value = false
      }
    }
  }
}

function askCancel(topic) {
  confirm.value = {
    title: '确认取消',
    message: '确定取消选择「${topic.name}」吗？取消后可重新选择。',
    okText: '确定取消',
    danger: true,
    action: async () => {
      acting.value = true
      try {
        // 先清掉该候选的审核流程记录，再删关系；与 PC 端 removeStudentTopicSelection 一致
        const vpRows = normalizeList(await getSomeRecordsView('MainVerifyProcess',
          { relationId: topic._relationId, tableName: 'RelTitleStudent', page: 1, size: 50 }))
        const vpIds = vpRows.map((r) => r.id).filter(Boolean)
        if (vpIds.length) await deleteNodes('MainVerifyProcess', vpIds)
        await deleteNodes('RelTitleStudent', [topic._relationId])
        confirm.value = null
        showToast('已取消，可以重新选择题目', 'success')
        await load()
        emit('changed')
      } catch (error) {
        confirm.value = null
        showToast(error.message || '取消失败', 'error')
      } finally {
        acting.value = false
      }
    }
  }
}

function askAcknowledge(topic) {
  confirm.value = {
    title: '审核不通过',
    message: `不通过原因：${topic.topicReasons || '未填写'}\n\n确认后将清除本条候选记录，你可以重新选择题目。`,
    okText: '确认并删除',
    danger: true,
    action: async () => {
      acting.value = true
      try {
        await acknowledgeRejectedTitleSelection(topic._relationId, props.student.id)
        confirm.value = null
        showToast('已确认，可重新选择题目', 'success')
        await load()
        emit('changed')
      } catch (error) {
        confirm.value = null
        showToast(error.message || '确认失败', 'error')
      } finally {
        acting.value = false
      }
    }
  }
}

/** 进入时若最近有一条不通过的选题，弹窗提醒学生确认（与 PC 端一致，每次会话只提醒一次） */
async function promptRejectedOnce() {
  const stuId = props.student?.id
  if (!stuId || typeof sessionStorage === 'undefined') return
  try {
    const raw = await getLatestRejectedTitleSelection(stuId)
    const data = raw?.data ?? raw
    const first = Array.isArray(data) ? data[0] : Array.isArray(data?.content) ? data.content[0] : data
    if (!first || auditOf(first) !== AUDIT_STATUS.NOTPASS) return
    const key = `h5_topicRejectedPrompt.${stuId}.${relationIdOf(first)}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    askAcknowledge(normalizeSelected(first))
  } catch {
    // 提醒失败不影响主流程
  }
}

watch(() => props.project?.internshipId, () => { load().then(promptRejectedOnce) })
onMounted(() => { load().then(promptRejectedOnce) })
</script>

<style scoped>
.panel-tabs { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; margin-bottom: 4px; border-radius: 9px; background: #eef2f7; }
.panel-tabs button { min-height: 38px; border: 0; border-radius: 7px; background: transparent; color: #66758a; cursor: pointer; font-size: 14px; }
.panel-tabs button.active { background: #fff; box-shadow: 0 2px 8px rgba(39, 57, 82, 0.1); color: var(--primary); font-weight: 650; }
.panel-tabs__badge { margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #dde4ee; color: #607087; font-size: 12px; }
.panel-tabs button.active .panel-tabs__badge { background: var(--primary); color: #fff; }
.apply-panel__rules { padding: 14px 18px; margin-top: 12px; }
.apply-panel__rule { display: flex; align-items: flex-start; gap: 8px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.apply-panel__rule svg { flex: 0 0 auto; margin-top: 3px; color: var(--primary); }
.apply-panel__list { padding: 22px; margin-top: 16px; }

.list-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.list-head h2 { font-size: 17px; }
.list-head > span { padding: 4px 9px; border-radius: 5px; background: #eef3f9; color: #607087; font-size: 12px; white-space: nowrap; }

.card-list { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
.card { padding: 14px 16px; border: 1px solid var(--line); border-radius: 8px; background: #fafbfd; }
.card__main { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.card__main strong { min-width: 0; font-size: 15px; line-height: 1.4; word-break: break-all; }
.card__meta { margin: 6px 0 0; color: #38465a; font-size: 13px; line-height: 1.5; }
.card__meta--muted { color: var(--muted); }
.card__meta--clamp { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.card__meta--reject { padding: 8px 10px; color: #9a520b; background: #fff8ed; border-radius: 6px; }
.card__final { color: #12805c; font-weight: 650; }
.card__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 12px; }

.status-tag { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }

.hint { margin: 8px 0 0; color: var(--muted); font-size: 13px; line-height: 1.6; }
.hint--warn { padding: 8px 12px; color: #9a520b; background: #fff8ed; border: 1px solid #f1d6ae; border-radius: 6px; }

.list-empty { display: flex; min-height: 120px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: #98a3b2; font-size: 13px; }
.loading-panel { display: flex; min-height: 120px; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--muted); font-size: 13px; }

.dialog-backdrop { position: fixed; z-index: 60; inset: 0; display: flex; padding: 20px; align-items: center; justify-content: center; background: rgba(15, 30, 52, 0.45); }
.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; }
.dialog h2 { font-size: 17px; }
.dialog--confirm { width: min(400px, 100%); }
.dialog--confirm .dialog__actions button { flex: 1 1 0; }
.dialog__summary { margin-top: 8px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.dialog__summary--pre { white-space: pre-line; }
.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }

.detail-grid { display: flex; flex-direction: column; margin-top: 12px; gap: 10px; font-size: 13px; text-align: left; }
.detail-row { display: grid; grid-template-columns: 84px 1fr; align-items: start; gap: 0 14px; }
.detail-row span { color: var(--muted); line-height: 1.6; }
.detail-row b { color: #27394f; font-weight: 600; word-break: break-all; }
.detail-row--block { grid-column: 1 / -1; }
.detail-row--block b { display: block; margin-top: 6px; white-space: pre-wrap; line-height: 1.6; }

@media (max-width: 560px) {
  .apply-panel__rules { padding: 12px 16px; }
  .apply-panel__list { padding: 16px; }
  .card { padding: 12px 14px; }
  .card__actions .button { flex: 1 1 0; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
