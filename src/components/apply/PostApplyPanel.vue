<template>
  <div class="apply-panel">
    <!-- 子页签：可选 / 已选 -->
    <div class="panel-tabs">
      <button type="button" :class="{ active: tab === 'available' }" @click="tab = 'available'">可选岗位</button>
      <button type="button" :class="{ active: tab === 'applied' }" @click="tab = 'applied'">
        已选<span class="panel-tabs__badge">{{ selectedPosts.length }}</span>
      </button>
    </div>

    <!-- 规则提示 -->
    <section class="surface apply-panel__rules">
      <p class="apply-panel__rule">
        <Info :size="15" />
        <span>最多可报 {{ MAX_APPLY_POSTS }} 个岗位（所有项目累计），已有审核通过的岗位后不能再报其他岗位。</span>
      </p>
      <p v-if="hasApprovedPost" class="hint hint--warn">您已有审核通过的岗位，报名已锁定。如需调整请联系管理员。</p>
      <p v-else-if="!loading && totalCount >= MAX_APPLY_POSTS && tab === 'available'" class="hint hint--warn">
        您已报名 {{ totalCount }} 个岗位，达到上限，无法继续报名
      </p>
    </section>

    <!-- 可选岗位 -->
    <section v-if="tab === 'available'" class="surface apply-panel__list">
      <div class="list-head">
        <h2>可选岗位</h2>
        <span>{{ availablePosts.length }} 个</span>
      </div>

      <div v-if="loading" class="loading-panel loading-panel--short">
        <LoadingSpinner :size="24" />
        <span>正在加载岗位</span>
      </div>
      <div v-else-if="loadFailed" class="list-empty">
        <p>岗位加载失败</p>
        <button class="button button--secondary button--small" type="button" @click="load">重试</button>
      </div>
      <div v-else-if="availablePosts.length" class="card-list">
        <article v-for="post in availablePosts" :key="post.internshipPostId" class="card">
          <div class="card__main">
            <strong>{{ post.internshipPostName }}</strong>
            <span class="card__quota" :class="{ 'card__quota--full': isFull(post) }">
              {{ post.nowPersonNum || 0 }} / {{ post.allPersonNum || 0 }}
            </span>
          </div>
          <p class="card__meta">{{ post.companyName || '—' }}</p>
          <p class="card__meta card__meta--muted">
            {{ post.postTypeName || post.internshipPostCode }}<template v-if="post.salary"> · 薪资 {{ post.salary }}</template>
          </p>
          <div class="card__actions">
            <button class="button button--secondary button--small" type="button" @click="openDetail(post)">详情</button>
            <button class="button button--primary button--small" type="button" :disabled="!canApply(post)" @click="askApply(post)">报名</button>
          </div>
        </article>
      </div>
      <div v-else class="list-empty">
        <BriefcaseBusiness :size="28" />
        <p>{{ hasApprovedPost ? '已有通过的岗位，无需再选' : '当前项目暂无可报名的岗位' }}</p>
      </div>
    </section>

    <!-- 已选岗位 -->
    <section v-else class="surface apply-panel__list">
      <div class="list-head">
        <h2>已选岗位</h2>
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
      <div v-else-if="selectedPosts.length" class="card-list">
        <article v-for="post in selectedPosts" :key="post.internshipPostId" class="card">
          <div class="card__main">
            <strong>{{ post.internshipPostName }}</strong>
            <span class="status-tag" :class="`status-tag--${statusClass(post.isAudit)}`">{{ statusText(post.isAudit) }}</span>
          </div>
          <p class="card__meta">{{ post.companyName || '—' }}</p>
          <p v-if="post.verifyRemark || post.remark" class="card__meta card__meta--muted">审核意见：{{ post.verifyRemark || post.remark }}</p>
          <div class="card__actions">
            <button class="button button--secondary button--small" type="button" @click="openDetail(post)">详情</button>
            <button
              v-if="canRollback(post)"
              class="button button--danger button--small"
              type="button"
              :disabled="acting"
              @click="askRollback(post)"
            >退回报名</button>
          </div>
        </article>
      </div>
      <div v-else class="list-empty">
        <ClipboardList :size="28" />
        <p>还没有报名岗位，可到「可选岗位」中报名</p>
      </div>
    </section>

    <!-- 岗位详情弹窗 -->
    <div v-if="detailVisible" class="dialog-backdrop" @click.self="detailVisible = false">
      <div class="dialog surface dialog--wide">
        <h2>岗位详情</h2>
        <div class="detail-grid">
          <div class="detail-row"><span>企业名称</span><b>{{ detail?.companyName || '—' }}</b></div>
          <div class="detail-row"><span>岗位名称</span><b>{{ detail?.internshipPostName || '—' }}</b></div>
          <div class="detail-row"><span>岗位编码</span><b>{{ detail?.internshipPostCode || '—' }}</b></div>
          <div class="detail-row"><span>岗位类型</span><b>{{ detail?.postTypeName || '—' }}</b></div>
          <div class="detail-row"><span>薪资</span><b>{{ detail?.salary || '—' }}</b></div>
          <div class="detail-row"><span>报名人数</span><b>{{ detail?.nowPersonNum || 0 }} / {{ detail?.allPersonNum || 0 }}</b></div>
          <div class="detail-row"><span>所属项目</span><b>{{ project.internshipName }}</b></div>
          <div v-if="detail?.majorNames || detail?.majorName" class="detail-row"><span>专业要求</span><b>{{ detail.majorNames || detail.majorName }}</b></div>
          <div v-if="detail?.remarks || detail?.postContent" class="detail-row detail-row--block"><span>岗位描述</span><b>{{ detail.remarks || detail.postContent }}</b></div>
        </div>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="detailVisible = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- 报名 / 退回确认弹窗 -->
    <div v-if="confirm" class="dialog-backdrop" @click.self="confirm = null">
      <div class="dialog surface dialog--confirm">
        <h2>{{ confirm.title }}</h2>
        <p class="dialog__summary">{{ confirm.message }}</p>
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
import { BriefcaseBusiness, ClipboardList, Info, RefreshCw } from '@lucide/vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import { useNotifier } from '@/services/notifier'
import { getSomeRecordsView, stuSelectPost } from '@/services/api'
import { AUDIT_STATUS, AUDIT_STATUS_NAME, MAX_APPLY_POSTS, SELF_INTERNSHIP_POST_CODE, VERIFY_LEVEL } from '@/services/constants'

const props = defineProps({
  /** { internshipId, internshipName } */
  project: { type: Object, required: true },
  /** 登录学生 { id, name } */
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

/** 当前项目下已审核通过的企业岗位（ViewVerifyProcessInternshipPostMerge） */
const allPosts = ref([])
/** 当前项目下本人的有效报名（按岗位去重，PASS 优先） */
const selectedPosts = ref([])
/** 跨项目累计已报名岗位数，用于上限提示 */
const totalCount = ref(0)

const ACTIVE_STATUSES = [AUDIT_STATUS.SAVE, AUDIT_STATUS.SUBMIT, AUDIT_STATUS.PASS]

const hasApprovedPost = computed(() => selectedPosts.value.some((p) => Number(p.isAudit) === AUDIT_STATUS.PASS))
const selectedPostIds = computed(() => new Set(selectedPosts.value.map((p) => String(p.internshipPostId)).filter((id) => id !== 'undefined')))

/** 可选 = 已通过的企业岗位 − 满员 − 已报 − 自主实习虚拟岗；已有通过记录则锁定 */
const availablePosts = computed(() => {
  if (hasApprovedPost.value) return []
  return allPosts.value.filter((row) =>
    row.internshipPostCode !== SELF_INTERNSHIP_POST_CODE &&
    (Number(row.nowPersonNum) || 0) < (Number(row.allPersonNum) || 0) &&
    !selectedPostIds.value.has(String(row.internshipPostId)))
})

function isFull(post) {
  return (Number(post.nowPersonNum) || 0) >= (Number(post.allPersonNum) || 0)
}

function canApply(post) {
  return !hasApprovedPost.value && totalCount.value < MAX_APPLY_POSTS && !isFull(post)
}

/** 仅系统自动通过（NO_VERIFY）的报名可由学生自行退回 */
function canRollback(post) {
  return Number(post.isAudit) === AUDIT_STATUS.PASS && Number(post.verifyTypeId) === VERIFY_LEVEL.NO_VERIFY
}

function statusText(isAudit) {
  return AUDIT_STATUS_NAME[Number(isAudit)] || '—'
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

/** 用非 Merge 视图：报名成功后立即可查（Merge 视图依赖异步创建的审核记录，可能短暂为空） */
async function querySelected(internshipId, studentId) {
  const rows = normalizeList(await getSomeRecordsView('ViewVerifyProcessRelStuInternshipPost',
    { internshipId, studentId, page: 1, size: 100 }))
  const map = new Map()
  for (const row of rows) {
    if (!ACTIVE_STATUSES.includes(Number(row.isAudit))) continue
    const key = String(row.internshipPostId)
    if (!map.has(key) || Number(row.isAudit) === AUDIT_STATUS.PASS) map.set(key, row)
  }
  return [...map.values()]
}

async function load() {
  const { internshipId } = props.project
  const studentId = props.student?.id
  if (!internshipId || !studentId) return
  loading.value = true
  loadFailed.value = false
  try {
    const [posts, selected, allRows] = await Promise.all([
      getSomeRecordsView('ViewVerifyProcessInternshipPostMerge', { internshipId, isAudit: AUDIT_STATUS.PASS, page: 1, size: 200 }),
      querySelected(internshipId, studentId),
      getSomeRecordsView('ViewVerifyProcessRelStuInternshipPost', { studentId, page: 1, size: 100 })
    ])
    allPosts.value = normalizeList(posts)
    selectedPosts.value = selected
    const dedup = new Map()
    for (const row of normalizeList(allRows)) {
      if (!ACTIVE_STATUSES.includes(Number(row.isAudit))) continue
      const key = String(row.internshipPostId)
      if (!dedup.has(key) || Number(row.isAudit) === AUDIT_STATUS.PASS) dedup.set(key, row)
    }
    totalCount.value = dedup.size
  } catch (error) {
    loadFailed.value = true
    showToast(error.message || '加载岗位失败', 'error')
  } finally {
    loading.value = false
  }
}

function openDetail(post) {
  detail.value = post
  detailVisible.value = true
}

function askApply(post) {
  if (hasApprovedPost.value) return showToast('您已有审核通过的岗位，无法继续报名', 'error')
  if (totalCount.value >= MAX_APPLY_POSTS) return showToast(`您已报名 ${MAX_APPLY_POSTS} 个岗位，无法继续报名`, 'error')
  if (selectedPostIds.value.has(String(post.internshipPostId))) return showToast('您已报名此岗位，请勿重复报名', 'error')
  if (isFull(post)) return showToast('当前岗位已经选满，无法报名', 'error')
  confirm.value = {
    title: '确认报名',
    message: `确定报名「${post.internshipPostName}」吗？`,
    okText: '确定报名',
    action: () => doApply(post)
  }
}

async function doApply(post) {
  acting.value = true
  try {
    const result = await stuSelectPost(props.student.id, 0, post.internshipPostId)
    confirm.value = null
    const passed = Number(result?.isAudit) === AUDIT_STATUS.PASS
    showToast(passed ? '报名成功，已自动通过' : '报名成功，等待审核', 'success')
    tab.value = 'applied'
    await load()
    emit('changed')
  } catch (error) {
    confirm.value = null
    showToast(error.message || '报名失败', 'error')
  } finally {
    acting.value = false
  }
}

function askRollback(post) {
  confirm.value = {
    title: '确认退回',
    message: `确定退回「${post.internshipPostName}」的报名吗？退回后可以重新选择岗位。`,
    okText: '确定退回',
    danger: true,
    action: () => doRollback(post)
  }
}

async function doRollback(post) {
  acting.value = true
  try {
    await stuSelectPost(props.student.id, post.internshipPostId, 0)
    confirm.value = null
    showToast('已退回，可以重新选择岗位', 'success')
    await load()
    emit('changed')
  } catch (error) {
    confirm.value = null
    showToast(error.message || '退回失败', 'error')
  } finally {
    acting.value = false
  }
}

watch(() => props.project?.internshipId, load)
onMounted(load)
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
.card__quota { flex: 0 0 auto; padding: 2px 8px; border-radius: 999px; background: #eef4ff; color: #1d54b0; font-size: 12px; font-weight: 650; }
.card__quota--full { background: #fdecec; color: var(--danger); }
.card__meta { margin: 6px 0 0; color: #38465a; font-size: 13px; line-height: 1.5; }
.card__meta--muted { color: var(--muted); }
.card__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px; }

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
