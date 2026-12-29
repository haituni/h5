<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main
      class="page-content apply-page"
      :class="{ 'apply-page--with-bar': applyType === 'self' && pageTab === 'form' && selectedInternshipId && !readonlyMode && !initialLoading }"
    >
      <section class="overview surface">
        <div>
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>申请实习</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
      </section>

      <div v-if="initialLoading" class="loading-panel surface">
        <LoadingSpinner :size="28" />
        <span>正在加载实习项目</span>
      </div>

      <template v-if="!initialLoading">
        <!-- 项目选择（所有申请类型共享） -->
        <section class="project-panel surface">
          <div class="section-heading">
            <span class="section-heading__icon"><BriefcaseBusiness :size="19" /></span>
            <h2>实习项目</h2>
          </div>
          <label v-if="projects.length > 1" class="select-wrap">
            <select v-model="selectedInternshipId" class="select" @change="onProjectChange">
              <option value="" disabled>请选择实习项目</option>
              <option v-for="p in projects" :key="p.internshipId" :value="p.internshipId">{{ projectLabel(p) }}</option>
            </select>
            <ChevronDown :size="18" />
          </label>
          <div v-else-if="projects.length === 1" class="post-value">
            <Briefcase :size="18" />
            <span>{{ projectLabel(projects[0]) }}</span>
          </div>
          <p v-if="loadFailed" class="hint hint--warn">实习项目加载失败，请下拉刷新重试</p>
          <p v-else-if="!projects.length" class="hint">暂无已安排的实习项目，请联系学校确认实习安排</p>
          <p v-else-if="selectedInternshipId && !applyTypes.length" class="hint hint--warn">当前项目暂未开放任何申请，请等候学校通知</p>
        </section>

        <!-- 申请类型页签：按项目开放的流程显示（岗位报名 / 选题 / 自主申报） -->
        <div v-if="selectedInternshipId && applyTypes.length" class="sub-tabs apply-types">
          <button
            v-for="t in applyTypes"
            :key="t.key"
            type="button"
            :class="{ active: applyType === t.key }"
            @click="switchApplyType(t.key)"
          >{{ t.label }}</button>
        </div>

        <template v-if="selectedInternshipId && applyType">
          <!-- 流程时间窗未开放：统一提示，不渲染操作面板 -->
          <section v-if="currentTypeIssue" class="form-panel surface">
            <p class="hint hint--warn">{{ currentTypeIssue.title }}（{{ currentTypeIssue.description }}）</p>
          </section>

          <!-- 岗位报名（校外实习） -->
          <PostApplyPanel
            v-else-if="applyType === 'post'"
            :key="`post_${selectedInternshipId}`"
            :project="selectedProject"
            :student="student"
            @changed="loadPage"
          />

          <!-- 选题（校内实习） -->
          <TopicSelectPanel
            v-else-if="applyType === 'topic'"
            :key="`topic_${selectedInternshipId}`"
            :project="selectedProject"
            :student="student"
            @changed="loadPage"
          />

          <!-- 自主申报（校外实习） -->
          <template v-else-if="applyType === 'self'">
          <div class="sub-tabs apply-self__tabs">
            <button type="button" :class="{ active: pageTab === 'form' }" @click="pageTab = 'form'">申请</button>
            <button type="button" :class="{ active: pageTab === 'record' }" @click="pageTab = 'record'">
              我的申请<span v-if="hasRecord" class="sub-tabs__badge">{{ statusText(record.isAudit) }}</span>
            </button>
          </div>

          <section v-if="pageTab === 'form' && hasOtherApprovedPost" class="project-panel project-panel--hint surface">
            <p class="hint hint--warn">您在该项目下已有审核通过的实习岗位，无法再申请自主实习</p>
          </section>

        <!-- 页签：我的申请 -->
        <section v-if="pageTab === 'record' && selectedInternshipId" class="record-panel surface">
          <div class="list-head">
            <h2>我的申请记录</h2>
            <button class="button button--secondary button--small" type="button" :disabled="recordLoading" @click="loadPage">
              <LoadingSpinner v-if="recordLoading" :size="14" />
              <RefreshCw v-else :size="14" />
              刷新
            </button>
          </div>

          <div v-if="!hasRecord" class="list-empty">
            <ClipboardList :size="26" />
            <p>暂无申请记录，可在下方填写并提交</p>
          </div>
          <template v-else>
            <div class="record-grid">
              <div class="record-row"><span class="record-label">实习单位</span><span>{{ record.selfCompanyName || '—' }}</span></div>
              <div class="record-row"><span class="record-label">实习岗位</span><span>{{ record.selfPostName || '—' }}</span></div>
              <div class="record-row"><span class="record-label">实习地址</span><span>{{ record.selfAddress || '—' }}</span></div>
              <div class="record-row"><span class="record-label">备注说明</span><span>{{ record.selfRemarks || '—' }}</span></div>
              <div class="record-row"><span class="record-label">指导老师</span><span>{{ contacts.teacher }}</span></div>
              <div class="record-row"><span class="record-label">辅导员</span><span>{{ contacts.counselor }}</span></div>
              <div class="record-row"><span class="record-label">审核状态</span><span><span class="status-tag" :class="`status-tag--${statusClass(record.isAudit)}`">{{ statusText(record.isAudit) }}</span></span></div>
              <div class="record-row"><span class="record-label">审核意见</span><span>{{ record.reason || '—' }}</span></div>
            </div>
            <div class="record-files" v-if="existingFiles.length">
              <span class="record-label">证明材料</span>
              <div v-for="file in existingFiles" :key="file.id" class="file-item">
                <span class="file-item__name">{{ file.fileName }}</span>
                <a class="file-item__action" :href="fileDownloadUrl(file)" target="_blank" rel="noopener noreferrer">下载</a>
                <button
                  v-if="canDeleteFiles"
                  class="file-item__action file-item__action--danger"
                  type="button"
                  @click="removeExistingFile(file)"
                >删除</button>
              </div>
            </div>
          </template>
        </section>

        <!-- 申请表单 -->
        <section
          v-if="pageTab === 'form' && selectedInternshipId && !readonlyMode"
          class="form-panel surface"
        >
          <div class="section-heading">
            <span class="section-heading__icon"><ClipboardPenLine :size="19" /></span>
            <div>
              <h2>{{ formTitle }}</h2>
              <p v-if="backReason" class="process-text">退回意见：{{ backReason }}</p>
              <p v-else-if="notPassReason" class="process-text">上次未通过：{{ notPassReason }}</p>
            </div>
          </div>

          <div class="form-section">
            <label class="form-label">实习单位 *</label>
            <input v-model="form.selfCompanyName" class="input" type="text" maxlength="200" placeholder="请输入实习单位名称" />
          </div>
          <div class="form-section">
            <label class="form-label">实习岗位 *</label>
            <input v-model="form.selfPostName" class="input" type="text" maxlength="200" placeholder="请输入岗位名称" />
          </div>
          <div class="form-section">
            <label class="form-label">实习地址 *</label>
            <input v-model="form.selfAddress" class="input" type="text" maxlength="500" placeholder="请输入实习地址" />
          </div>
          <div class="form-section">
            <label class="form-label">备注说明</label>
            <textarea v-model="form.selfRemarks" class="input textarea" rows="3" maxlength="1000" placeholder="可填写联系人、内推来源、实习时段等"></textarea>
          </div>
          <div class="form-section">
            <label class="form-label">证明材料（可选，最多 5 个，单个 ≤ 20MB）</label>
            <button class="button button--secondary" type="button" :disabled="totalFileCount >= 5" @click="fileInputRef?.click()">
              <Paperclip :size="16" />
              选择文件
            </button>
            <input ref="fileInputRef" class="file-input" type="file" multiple :accept="acceptStr" @change="onFileChange" />
            <div v-for="(file, index) in newFiles" :key="`n_${index}`" class="file-item">
              <span class="file-item__name">{{ file.name }}（{{ formatSize(file.size) }}）</span>
              <button class="file-item__action file-item__action--danger" type="button" @click="newFiles.splice(index, 1)">移除</button>
            </div>
          </div>

        </section>

        <section v-else-if="pageTab === 'form' && selectedInternshipId && readonlyMode && hasRecord" class="form-panel surface">
          <p class="hint">当前申请处于「{{ statusText(record.isAudit) }}」状态，不可修改{{ isApprovedEditable ? '，可点击上方「编辑申请」修改内容' : '' }}。</p>
          <button v-if="isApprovedEditable" class="button button--primary button--block" type="button" @click="mode = 'approvedEdit'; syncFormFromRecord()">编辑申请</button>
        </section>
          </template>
        </template>
      </template>
    </main>

    <!-- 吸底提交栏（仅自主申报的申请页签） -->
    <div
      v-if="applyType === 'self' && pageTab === 'form' && selectedInternshipId && !readonlyMode && !initialLoading"
      class="action-bar"
    >
      <div class="action-bar__status">
        <ClipboardList :size="15" />
        <span>{{ form.selfCompanyName ? form.selfCompanyName : '请填写实习单位 / 岗位 / 地址' }}</span>
      </div>
      <button class="button button--primary action-bar__main" type="button" :disabled="submitting" @click="submit">
        <LoadingSpinner v-if="submitting" :size="16" />
        <Send v-else :size="16" />
        {{ submitLabel }}
      </button>
    </div>

    <MobileNav />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import {
  Briefcase,
  BriefcaseBusiness,
  ChevronDown,
  ClipboardList,
  ClipboardPenLine,
  Paperclip,
  RefreshCw,
  Send
} from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import PostApplyPanel from '@/components/apply/PostApplyPanel.vue'
import TopicSelectPanel from '@/components/apply/TopicSelectPanel.vue'
import {
  applySelfInternship,
  deleteOssFiles,
  getOssFiles,
  getSomeRecordsView,
  selfInternshipContacts,
  updateApprovedSelfInternship,
  uploadFiles
} from '@/services/api'
import { PROCESS_TYPE } from '@/services/constants'
import { useNotifier } from '@/services/notifier'
import { getStoredStudent } from '@/services/storage'

const REL_TABLE_NAME = 'RelStuInternshipPost'
const SELF_POST_CODE = 'SELF_INTERNSHIP'
const AUDIT = { SAVE: -1, SUBMIT: 0, PASS: 1, NOTPASS: 2, BACK: 3 }
const MAX_FILE_COUNT = 5
const MAX_SINGLE_MB = 20
const MAX_TOTAL_MB = 50
const ALLOWED_EXTS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip', 'rar', '7z', 'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp']
const acceptStr = ALLOWED_EXTS.map(e => `.${e}`).join(',')

const { showToast } = useNotifier()
const student = ref(getStoredStudent() || {})
const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})

const initialLoading = ref(true)
const loadFailed = ref(false)
const projects = ref([])
const selectedInternshipId = ref(null)
const projectStates = new Map()

const record = ref(null)
const hasOtherApprovedPost = ref(false)
const recordLoading = ref(false)
const contacts = ref({ teacher: '—', counselor: '—' })

const mode = ref('create') // create / resubmit / back / readonly / approvedEdit
const pageTab = ref('form') // form / record
const form = ref({ selfCompanyName: '', selfPostName: '', selfAddress: '', selfRemarks: '' })
const existingFiles = ref([])
const newFiles = ref([])
const fileInputRef = ref(null)
const submitting = ref(false)

const selectedProject = computed(() => projects.value.find(
  p => String(p.internshipId) === String(selectedInternshipId.value)
))
const hasRecord = computed(() => !!record.value?.relationId)
const readonlyMode = computed(() => mode.value === 'readonly')
const isApprovedEditable = computed(() =>
  Number(record.value?.isAudit) === AUDIT.PASS && Boolean(record.value?.isAllVerified)
)
const canDeleteFiles = computed(() => mode.value !== 'approvedEdit' && !readonlyMode.value)

/** 申请类型：按项目开放的业务流程显示；issue 为流程时间窗异常 */
const APPLY_TYPES = [
  { key: 'post', label: '岗位报名', code: PROCESS_TYPE.EXTERNAL_STUDENT_SELECT_POST, name: '岗位报名' },
  { key: 'topic', label: '选题', code: PROCESS_TYPE.INTERNAL_STUDENT_TEACHER_MATCH, name: '选题' },
  { key: 'self', label: '自主申报', code: PROCESS_TYPE.EXTERNAL_STUDENT_SELF_DECLARATION, name: '自主实习申报' }
]
const PROCESS_KEY_BY_CODE = Object.fromEntries(APPLY_TYPES.map((t) => [t.code, t.key]))

const applyType = ref('')

/** 流程时间窗检查：未设置 / 未开始 / 已结束 / 区间非法 */
function processIssue(process, name) {
  if (!process) return null
  const start = new Date(process.startTime ?? '')
  const end = new Date(process.endTime ?? '')
  if (!process.startTime || !process.endTime || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return { title: `${name}时间尚未正确设置`, description: '请联系管理员检查流程时间' }
  }
  const now = new Date()
  const range = `${fmt(process.startTime)} 至 ${fmt(process.endTime)}`
  if (now < start) return { title: `${name}尚未开始`, description: `开放时间：${range}` }
  if (now > end) return { title: `${name}已结束`, description: `开放时间：${range}` }
  return null
}

const applyTypes = computed(() => {
  const project = selectedProject.value
  if (!project) return []
  return APPLY_TYPES
    .filter((t) => project.processes?.[t.key])
    .map((t) => ({ ...t, issue: processIssue(project.processes[t.key], t.name) }))
})

const currentTypeIssue = computed(() => applyTypes.value.find((t) => t.key === applyType.value)?.issue || null)

/** 当前项目下可用类型变化时校正 applyType：不可用则回落到第一个可用类型 */
function syncApplyType() {
  const keys = applyTypes.value.map((t) => t.key)
  if (!keys.length) {
    applyType.value = ''
    return
  }
  if (!keys.includes(applyType.value)) applyType.value = keys[0]
}

function switchApplyType(key) {
  if (applyType.value === key) return
  applyType.value = key
  if (key === 'self') enterProject(selectedInternshipId.value)
}

const formTitle = computed(() => {
  if (mode.value === 'approvedEdit') return '编辑已通过的申请'
  if (mode.value === 'resubmit') return '重新提交申请'
  if (mode.value === 'back') return '修改并重新提交'
  return '提交自主实习申请'
})
const submitLabel = computed(() => {
  if (mode.value === 'approvedEdit') return '保存修改'
  if (mode.value === 'resubmit') return '重新提交'
  if (mode.value === 'back') return '修改重提'
  return '提交申请'
})
const backReason = computed(() => (mode.value === 'back' ? record.value?.reason || '' : ''))
const notPassReason = computed(() => (mode.value === 'resubmit' ? record.value?.reason || '' : ''))

const totalFileCount = computed(() => existingFiles.value.length + newFiles.value.length)

function fmt(value) {
  const date = new Date(value ?? '')
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function projectLabel(p) {
  const name = p.internshipName || ''
  const start = p.startTime ? String(p.startTime).substring(0, 10) : ''
  const end = p.endTime ? String(p.endTime).substring(0, 10) : ''
  return start && end ? `${name}（${start} 至 ${end}）` : name
}

function statusText(isAudit) {
  const code = Number(isAudit)
  return { [-1]: '保存未提交', 0: '待审核', 1: '审核通过', 2: '审核不通过', 3: '已退回' }[code] || '未知状态'
}
function statusClass(isAudit) {
  const code = Number(isAudit)
  if (code === AUDIT.PASS) return 'ok'
  if (code === AUDIT.NOTPASS || code === AUDIT.BACK) return 'bad'
  if (code === AUDIT.SUBMIT || code === AUDIT.SAVE) return 'warn'
  return 'bad'
}

function normalizeList(res) {
  const data = res
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.content)) return data.content
  return []
}

function hasRecordComputed() {
  return !!record.value?.relationId
}

function syncFormFromRecord(source = record.value) {
  form.value.selfCompanyName = source?.selfCompanyName || ''
  form.value.selfPostName = source?.selfPostName || ''
  form.value.selfAddress = source?.selfAddress || ''
  form.value.selfRemarks = source?.selfRemarks || ''
}

async function loadExistingFiles(relationId) {
  try {
    existingFiles.value = normalizeList(await getOssFiles(relationId, REL_TABLE_NAME))
      .map((f) => ({
        id: f.id,
        fileName: f.fileName || '未知文件',
        fileSize: Number(f.fileSize) || 0,
      }))
  } catch {
    existingFiles.value = []
  }
}

function fileDownloadUrl(file) {
  return `/api/common/minio/download/${file.id}`
}

async function removeExistingFile(file) {
  try {
    await deleteOssFiles([file.id])
    existingFiles.value = existingFiles.value.filter((f) => f.id !== file.id)
    showToast('附件已删除', 'success')
  } catch (error) {
    showToast(error.message || '删除失败', 'error')
  }
}

function onFileChange(event) {
  const incoming = Array.from(event.target.files || [])
  event.target.value = ''
  for (const file of incoming) {
    const ext = (file.name || '').split('.').pop().toLowerCase()
    if (!ALLOWED_EXTS.includes(ext)) {
      showToast(`不支持 .${ext} 格式`, 'error')
      continue
    }
    if (file.size > MAX_SINGLE_MB * 1024 * 1024) {
      showToast(`「${file.name}」超过 ${MAX_SINGLE_MB}MB 限制`, 'error')
      continue
    }
    if (totalFileCount.value >= MAX_FILE_COUNT) {
      showToast(`最多 ${MAX_FILE_COUNT} 个文件`, 'error')
      break
    }
    if (existingFiles.value.some((f) => f.fileName === file.name) || newFiles.value.some((f) => f.name === file.name && f.size === file.size)) {
      showToast(`「${file.name}」已存在`, 'error')
      continue
    }
    newFiles.value.push({ name: file.name, size: file.size, raw: file })
  }
}

function formatSize(bytes) {
  if (!bytes) return '0 KB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

async function loadContacts() {
  const relationId = record.value?.relationId
  if (!relationId) {
    contacts.value = { teacher: '—', counselor: '—' }
    return
  }
  try {
    const data = await selfInternshipContacts(relationId)
    contacts.value = { teacher: data?.teacher || '待分配', counselor: data?.counselor || '待分配' }
  } catch {
    contacts.value = { teacher: '加载失败', counselor: '加载失败' }
  }
}

function applyProjectStates(rows, internshipIds) {
  const states = new Map(internshipIds.map((id) => [String(id), { currentRecord: null, hasOtherApprovedPost: false }]))
  rows.forEach((row) => {
    const state = states.get(String(row.internshipId))
    if (!state) return
    if (row.internshipPostCode === SELF_POST_CODE) {
      if (!state.currentRecord) state.currentRecord = row
    } else if (Number(row.isAudit) === AUDIT.PASS) {
      state.hasOtherApprovedPost = true
    }
  })
  return states
}

function enterProject(internshipId) {
  const state = projectStates.get(String(internshipId))
  record.value = state?.currentRecord || null
  hasOtherApprovedPost.value = state?.hasOtherApprovedPost || false
  existingFiles.value = []
  newFiles.value = []
  // 已有记录（待审核/已通过等）默认落在「我的申请」，可提交时落在「申请」表单
  pageTab.value = hasRecordComputed() ? 'record' : 'form' 
  const isAudit = Number(record.value?.isAudit)
  if (!record.value) {
    mode.value = 'create'
    syncFormFromRecord(null)
  } else if (isAudit === AUDIT.NOTPASS) {
    mode.value = 'resubmit'
    syncFormFromRecord()
  } else if (isAudit === AUDIT.BACK) {
    mode.value = 'back'
    syncFormFromRecord()
    if (record.value?.relationId) loadExistingFiles(record.value.relationId)
  } else if (mode.value !== 'approvedEdit' || !isApprovedEditable.value) {
    mode.value = 'readonly'
    syncFormFromRecord()
    if (record.value?.relationId) loadExistingFiles(record.value.relationId)
  }
  loadContacts()
}

function onProjectChange() {
  enterProject(selectedInternshipId.value)
}

async function loadPage() {
  const userId = student.value?.id
  if (!userId) return
  recordLoading.value = true
  try {
    // 1) 学生已分配的实习项目
    const assigned = normalizeList(await getSomeRecordsView('RelIntershipUser', { userId, page: 1, size: 500 }))
      .map((r) => r.internshipId).filter(Boolean)
    const assignedIds = [...new Set(assigned.map(String))]
    if (!assignedIds.length) {
      projects.value = []
      selectedInternshipId.value = null
      enterProject(null)
      return
    }
    // 2) 项目安排审核是否全部通过（学生入项审核）
    const approvals = normalizeList(await getSomeRecordsView('ViewVerifyProcessRelIntershipUserMerge',
      { userId, processTypeCode: 'STUDENT_SELECT_INTERNSHIP', page: 1, size: 500 }))
    const approvedIds = new Set(approvals
      .filter((row) => Number(row.isAudit) === AUDIT.PASS && (row.isAllVerified === true || row.isAllVerified === 1))
      .map((row) => String(row.internshipId)))
    // 3) 各项目详情（逐个查询，项目数通常 1~3 个）
    const projectDetails = (await Promise.all(
      assignedIds.map((id) => getSomeRecordsView('ViewMainInternship', { id, page: 1, size: 1 }))
    )).flatMap(normalizeList)
    // 4) 各项目的申请流程（岗位报名 / 选题 / 自主申报）：一次取回该项目全部流程，再按类型分拣
    const processes = (await Promise.all(
      assignedIds.map((id) => getSomeRecordsView('ViewRelProcessInternship', { internshipId: id, page: 1, size: 50 }))
    )).flatMap(normalizeList)
    // 5) 各项目的申报记录与已通过企业岗位
    const postRows = normalizeList(await getSomeRecordsView('ViewVerifyProcessRelStuInternshipPostMerge',
      { studentId: userId, page: 1, size: 500 }))
    const states = applyProjectStates(postRows, assignedIds)
    projectStates.clear()
    states.forEach((v, k) => projectStates.set(k, v))

    const processByProject = new Map()
    processes.forEach((process) => {
      const key = PROCESS_KEY_BY_CODE[process.processTypeCode]
      if (!key) return
      const id = String(process.internshipId)
      if (!processByProject.has(id)) processByProject.set(id, {})
      // 同类型多条流程时取第一条
      if (!processByProject.get(id)[key]) processByProject.get(id)[key] = process
    })
    projects.value = projectDetails
      .filter((project) => approvedIds.has(String(project.id)))
      .map((project) => {
        const typed = processByProject.get(String(project.id)) || {}
        const selfProcess = typed.self || null
        return {
          internshipId: project.id,
          internshipName: project.name,
          intTypeName: project.intTypeName,
          // 选题提交时需判断该项目是否无需审核
          verifyTypeId: typed.topic?.verifyTypeId,
          processes: typed,
          // 以下为自主申报沿用字段
          startTime: selfProcess?.startTime,
          endTime: selfProcess?.endTime,
          process: selfProcess,
          assignmentApproved: approvedIds.has(String(project.id)),
        }
      })
    const stillExists = projects.value.some(
      (p) => String(p.internshipId) === String(selectedInternshipId.value)
    )
    if (!stillExists) {
      selectedInternshipId.value = projects.value.length === 1 ? projects.value[0].internshipId : null
    }
    mode.value = 'create'
    // 先按当前项目可用类型校正申请类型，再进项目
    syncApplyType()
    enterProject(selectedInternshipId.value)
  } catch (error) {
    console.error('加载自主实习项目失败:', error)
    loadFailed.value = true
  } finally {
    recordLoading.value = false
  }
}

function validateForm() {
  if (!form.value.selfCompanyName.trim()) return '请输入实习单位'
  if (form.value.selfCompanyName.length > 200) return '实习单位不超过 200 字'
  if (!form.value.selfPostName.trim()) return '请输入岗位名称'
  if (form.value.selfPostName.length > 200) return '岗位名称不超过 200 字'
  if (!form.value.selfAddress.trim()) return '请输入实习地址'
  if (form.value.selfAddress.length > 500) return '实习地址不超过 500 字'
  if (form.value.selfRemarks.length > 1000) return '备注不超过 1000 字'
  return ''
}

async function submit() {
  if (!selectedInternshipId.value) {
    showToast('请先选择实习项目', 'error')
    return
  }
  const message = validateForm()
  if (message) {
    showToast(message, 'error')
    return
  }
  submitting.value = true
  try {
    const payload = {
      internshipId: selectedInternshipId.value,
      selfCompanyName: form.value.selfCompanyName.trim(),
      selfPostName: form.value.selfPostName.trim(),
      selfAddress: form.value.selfAddress.trim(),
      selfRemarks: form.value.selfRemarks.trim(),
    }
    if (mode.value === 'approvedEdit') {
      await updateApprovedSelfInternship({ relationId: record.value.relationId, ...payload })
    } else {
      const data = await applySelfInternship(payload)
      const relId = data?.relStuInternshipPostId
      if (!relId) throw new Error('后端未返回申请记录 id，附件无法关联')
      if (newFiles.value.length) {
        await uploadFiles(newFiles.value.map((f) => f.raw), relId, REL_TABLE_NAME)
      }
    }
    showToast(mode.value === 'approvedEdit' ? '修改成功' : '提交成功', 'success')
    newFiles.value = []
    if (mode.value === 'approvedEdit') {
      await loadExistingFiles(record.value.relationId)
      mode.value = 'readonly'
      showToast('可等待老师审核后查看结果', 'info')
    } else {
      await loadPage()
      pageTab.value = 'record'
    }
  } catch (error) {
    showToast(error.message || '提交失败，请重试', 'error')
  } finally {
    submitting.value = false
  }
}

// 进入页面即加载
onMounted(async () => {
  initialLoading.value = true
  await loadPage()
  initialLoading.value = false
})
</script>

<style scoped>
.apply-page { position: relative; }

.overview {
  display: flex;
  min-height: 110px;
  padding: 22px 26px;
  align-items: center;
  background: #fff;
}
.overview__eyebrow { color: var(--primary); font-size: 13px; font-weight: 650; }
.overview h1 { margin-top: 6px; font-size: 24px; }
.overview__student { margin-top: 8px; color: var(--muted); font-size: 14px; }

.project-panel, .record-panel, .form-panel { padding: 22px; }
.record-panel, .form-panel { margin-top: 16px; }

.section-heading { display: flex; align-items: center; margin-bottom: 12px; }
.section-heading__icon {
  display: grid;
  width: 36px;
  height: 36px;
  margin-right: 12px;
  place-items: center;
  border-radius: 7px;
  background: var(--primary-soft);
  color: var(--primary);
}
.section-heading h2 { font-size: 17px; }
.process-text { margin-top: 4px; color: var(--warning, #ad5a06); font-size: 12px; }

.select-wrap { position: relative; display: block; }
.select-wrap > svg { position: absolute; top: 14px; right: 14px; color: #7f8ca0; pointer-events: none; }

.select, .input {
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid #cfd7e3;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #38465a;
  font-size: 14px;
}
.textarea { padding: 10px 12px; min-height: 84px; }
.post-value {
  display: flex;
  min-height: 44px;
  padding: 0 12px;
  align-items: center;
  border-radius: 7px;
  gap: 10px;
  background: #f6f8fb;
  color: #38465a;
  font-size: 14px;
}

.hint { margin-top: 10px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.hint--warn { color: #9a520b; background: #fff8ed; border: 1px solid #f1d6ae; border-radius: 7px; padding: 10px 12px; }

.list-head { display: flex; align-items: center; justify-content: space-between; }
.list-head h2 { font-size: 16px; }

.list-empty {
  display: flex;
  min-height: 120px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 8px;
  color: #98a3b2;
  font-size: 13px;
}

.record-grid { display: grid; gap: 10px; margin-top: 12px; }
.record-row { display: grid; grid-template-columns: 84px 1fr; gap: 10px; font-size: 13px; }
.record-label { color: var(--muted); }

.status-tag { padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }

.record-files { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.file-item {
  display: flex;
  padding: 8px 10px;
  align-items: center;
  gap: 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #f7f9fc;
}
.file-item__name { min-width: 0; flex: 1; font-size: 13px; color: #38465a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-item__action { flex: 0 0 auto; color: var(--primary); font-size: 13px; background: none; border: 0; cursor: pointer; }
.file-item__action--danger { color: var(--danger); }

.form-section { padding: 14px 0; border-bottom: 1px solid var(--line); }
.form-label { display: block; margin-bottom: 8px; color: #344156; font-size: 14px; font-weight: 650; }
.file-input { display: none; }

.button--block { width: 100%; margin-top: 18px; }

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
.sub-tabs button {
  min-height: 40px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #66758a;
  cursor: pointer;
  font-size: 14px;
}
.sub-tabs button.active { background: var(--primary); color: #fff; font-weight: 650; }
.sub-tabs__badge {
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  font-size: 12px;
}
.sub-tabs button:not(.active) .sub-tabs__badge { background: #eef2f7; color: #607087; }

/* 申请类型页签（一级）：最多 3 个，按数量自适应列数 */
.apply-types { grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); margin-top: 16px; }
/* 自主申报内的子页签（二级）：灰底白块，与一级类型页签区分层级；类型页签已吸顶，这里不再吸顶 */
.apply-self__tabs { position: static; margin-top: 12px; background: #eef2f7; box-shadow: none; backdrop-filter: none; }
.apply-self__tabs button.active { background: #fff; color: var(--primary); box-shadow: 0 2px 8px rgba(39, 57, 82, 0.1); }
.apply-self__tabs button:not(.active) .sub-tabs__badge { background: #dde4ee; }
.apply-self__tabs button.active .sub-tabs__badge { background: var(--primary); color: #fff; }
.project-panel--hint { padding: 14px 22px; margin-top: 12px; }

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
.action-bar__status {
  display: flex;
  min-width: 0;
  flex: 1 1 0;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 12px;
}
.action-bar__status span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.action-bar__main { flex: 0 0 auto; min-width: 132px; white-space: nowrap; }

/* 申请页签有吸底栏，预留空间 */
.apply-page--with-bar { padding-bottom: calc(130px + env(safe-area-inset-bottom)); }

@media (max-width: 560px) {
  .overview, .project-panel, .record-panel, .form-panel { padding: 18px 16px; }
  .overview h1 { font-size: 21px; }
}
</style>
