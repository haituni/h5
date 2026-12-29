<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content teacher-page" :class="{ 'teacher-page--remind': pageTab === 'remind' }">
      <section class="overview surface">
        <div>
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>学生打卡查看</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
        <div class="overview__role" :class="`overview__role--${roleLabelClass}`">
          <span>当前身份</span>
          <strong>{{ roleLabel }}</strong>
        </div>
      </section>

      <div v-if="initialLoading" class="loading-panel surface">
        <LoadingSpinner :size="28" />
        <span>正在加载学生打卡数据</span>
      </div>

      <template v-else>
        <div class="sub-tabs">
          <button type="button" :class="{ active: pageTab === 'stats' }" @click="switchPageTab('stats')">统计</button>
          <button type="button" :class="{ active: pageTab === 'remind' }" @click="switchPageTab('remind')">
            提醒<span v-if="targets.length" class="sub-tabs__badge">{{ targets.length }}</span>
          </button>
        </div>

        <!-- 页签：统计 -->
        <template v-if="pageTab === 'stats'">
          <!-- 身份未识别：既无辖班级绑定，也非校内老师；明确提示而不是停在「识别中」 -->
          <section v-if="!viewRole" class="empty-state surface">
            <UserSearch :size="30" />
            <template v-if="isCounselorJob">
              <h2>当前账号暂无关联班级</h2>
              <p>身份类别为辅导员，但尚未绑定班级。请先在「辅导员班级对应」中为该账号配置所辖班级。</p>
            </template>
            <template v-else>
              <h2>未识别为辅导员或指导老师</h2>
              <p>请确认该账号已在「辅导员班级对应」中绑定班级，或身份类别为校内老师且有指导的实习项目。</p>
            </template>
          </section>

          <template v-else>
          <section class="filters surface">
            <button class="filter-toggle" type="button" @click="filtersOpen = !filtersOpen">
              <SlidersHorizontal :size="16" />
              <span class="filter-toggle__summary">{{ filterSummary }}</span>
              <ChevronDown :size="16" class="filter-toggle__chevron" :class="{ open: filtersOpen }" />
            </button>
            <div v-show="filtersOpen" class="filter-grid">
            <label v-if="showRoleSwitch" class="filter-item">
              <span class="filter-label">统计身份</span>
              <div class="role-switch">
                <button type="button" :class="{ active: viewRole === 'COUNSELOR' }" @click="switchRole('COUNSELOR')">辅导员</button>
                <button type="button" :class="{ active: viewRole === 'SCHOOL_TEACHER' }" @click="switchRole('SCHOOL_TEACHER')">指导老师</button>
              </div>
            </label>
            <label v-if="viewRole === 'COUNSELOR' && classOptions.length" class="filter-item">
              <span class="filter-label">班级</span>
              <select v-model="classId" class="select" @change="load">
                <option value="">全部所辖班级</option>
                <option v-for="item in classOptions" :key="item.classId" :value="item.classId">{{ item.className }}</option>
              </select>
            </label>
            <label v-if="viewRole === 'SCHOOL_TEACHER'" class="filter-item">
              <span class="filter-label">实习项目</span>
              <select v-model="internshipId" class="select" :disabled="!projectOptions.length" @change="load">
                <option value="" disabled>请选择实习项目</option>
                <option v-for="item in projectOptions" :key="item.internshipId" :value="item.internshipId">{{ item.internshipName }}</option>
              </select>
            </label>
            <label class="filter-item">
              <span class="filter-label">统计日期</span>
              <input v-model="statDate" class="select" type="date" :max="todayStr" @change="load" />
            </label>
            <label class="filter-item">
              <span class="filter-label">学生姓名</span>
              <input v-model="studentName" class="select" type="text" placeholder="可留空" @keyup.enter="load" />
            </label>
            <label class="filter-item">
              <span class="filter-label">学号/工号</span>
              <input v-model="studentAccount" class="select" type="text" placeholder="输入学号/工号" @keyup.enter="load" />
            </label>
          </div>
            <div class="filter-actions">
              <button class="button button--secondary" type="button" :disabled="listLoading" @click="load">
                <LoadingSpinner v-if="listLoading" :size="16" />
                <RefreshCw v-else :size="16" />
                刷新
              </button>
              <button class="button button--secondary" type="button" :disabled="exporting || !canQuery" @click="handleExport">
                <LoadingSpinner v-if="exporting" :size="16" />
                <Download v-else :size="16" />
                {{ exporting ? '正在导出' : '导出实习信息' }}
              </button>
            </div>
            <p v-if="!canQuery" class="filter-hint">{{ cannotQueryTip }}</p>
          </section>

          <section v-if="canQuery" class="summary surface">
            <div class="summary-item"><strong>{{ summary.total }}</strong><span>应打卡人次</span></div>
            <div class="summary-item summary-item--ok"><strong>{{ summary.full }}</strong><span>签到签退齐全</span></div>
            <div class="summary-item summary-item--warn"><strong>{{ summary.partial }}</strong><span>缺一</span></div>
            <div class="summary-item summary-item--bad"><strong>{{ summary.none }}</strong><span>未打卡</span></div>
          </section>

          <section v-if="canQuery" class="tabs surface">
            <div class="status-tabs">
              <button type="button" :class="{ active: statusTab === 'ALL' }" @click="switchTab('ALL')">全部</button>
              <button type="button" :class="{ active: statusTab === 'SIGNED' }" @click="switchTab('SIGNED')">已打卡</button>
              <button type="button" :class="{ active: statusTab === 'NONE' }" @click="switchTab('NONE')">未打卡</button>
            </div>
          </section>

          <section v-if="canQuery" class="list surface">
            <div class="list-head">
              <h2>学生打卡明细</h2>
              <span>{{ total }} 条</span>
            </div>
            <div v-if="rows.length" class="student-list">
              <article
                v-for="row in rows"
                :key="`${row.studentId}-${row.stuInternshipId}`"
                class="student-item student-item--link"
                @click="openDetail(row)"
              >
                <div class="student-item__main">
                  <strong>{{ row.studentName }}</strong>
                  <span class="student-item__account">{{ row.studentAccount }}</span>
                  <span class="status-tag" :class="`status-tag--${statusClass(row.signStatus)}`">{{ statusText(row) }}</span>
                  <ChevronRight :size="16" class="student-item__chevron" />
                </div>
                <p class="student-item__meta">{{ row.className }} · {{ row.internshipName }}</p>
                <p class="student-item__meta" :class="{ 'student-item__meta--gap': row.companyName }">
                  <template v-if="row.companyName">{{ row.companyName }} · </template>{{ row.internshipPostName }}
                </p>
                <p class="student-item__time">
                  签到 {{ row.signInTime ? formatTime(row.signInTime) : '—' }}
                  <template v-if="row.signOutRequired !== false">｜签退 {{ row.signOutTime ? formatTime(row.signOutTime) : '—' }}</template>
                </p>
              </article>
            </div>
            <div v-else class="list-empty">
              <ClipboardList :size="28" />
              <p>当前筛选下没有学生打卡数据</p>
            </div>
            <div v-if="total > size" class="pager">
              <button class="button button--secondary button--small" type="button" :disabled="page <= 1" @click="goPage(page - 1)">上一页</button>
              <span>第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 条</span>
              <button class="button button--secondary button--small" type="button" :disabled="page >= totalPages" @click="goPage(page + 1)">下一页</button>
            </div>
            <p class="list-tip">点击学生卡片可查看当日打卡明细（地址 / 照片）</p>
          </section>
          </template>
        </template>

        <!-- 页签：提醒（未打卡名单 + 电话） -->
        <template v-else>
          <section class="remind-panel surface">
            <div class="list-head">
              <h2>未打卡学生名单</h2>
              <button class="button button--secondary button--small" type="button" :disabled="remindLoading" @click="loadRemindTargets">
                <LoadingSpinner v-if="remindLoading" :size="14" />
                <RefreshCw v-else :size="14" />
                刷新名单
              </button>
            </div>
            <p class="remind-hint">
              <template v-if="statDate !== todayStr">仅可提醒当天（{{ todayStr }}）未打卡的学生，当前查看日期为 {{ statDate }}。</template>
              <template v-else>统计日 {{ statDate }}：共 {{ targets.length }} 名学生未完成打卡，可直接拨打下方电话。<template v-if="targetsMissingPhone">其中 {{ targetsMissingPhone }} 人未登记电话。</template></template>
            </p>
            <div v-if="remindLoading" class="loading-panel loading-panel--short">
              <LoadingSpinner :size="24" />
              <span>正在获取名单</span>
            </div>
            <div v-else-if="targets.length" class="target-list">
              <div v-for="(target, index) in targets" :key="target.studentAccount" class="target-item">
                <span class="target-item__index">{{ index + 1 }}</span>
                <div class="target-item__body">
                  <strong>{{ target.studentName }}</strong>
                  <span>{{ target.studentAccount }} · {{ target.className }} · {{ statusText(target) }}</span>
                </div>
                <a v-if="target.phone" class="target-item__phone" :href="`tel:${target.phone}`">{{ target.phone }}</a>
                <span v-else class="target-item__phone target-item__phone--missing">未登记</span>
              </div>
            </div>
            <div v-else class="list-empty">
              <ClipboardList :size="28" />
              <p>当前范围内没有未打卡的学生</p>
            </div>
          </section>
        </template>
      </template>
    </main>

    <!-- 吸底操作栏（仅提醒页签）：发送系统提醒 -->
    <div v-if="pageTab === 'remind' && !initialLoading" class="action-bar">
      <div class="action-bar__status"><Send :size="15" /><span>名单 {{ targets.length }} 人<template v-if="targetsMissingPhone"> · {{ targetsMissingPhone }} 人未登记电话</template></span></div>
      <button
        class="button button--primary action-bar__main"
        type="button"
        :disabled="!targets.length || remindSending || statDate !== todayStr"
        :title="statDate !== todayStr ? '仅可提醒当天未打卡学生' : ''"
        @click="askRemind"
      >
        <LoadingSpinner v-if="remindSending" :size="16" />
        <Send v-else :size="16" />
        发送系统提醒
      </button>
    </div>

    <!-- 发送提醒确认弹窗（防误触） -->
    <div v-if="remindConfirmVisible" class="dialog-backdrop" @click.self="remindConfirmVisible = false">
      <div class="dialog surface dialog--confirm">
        <h2>提醒未打卡</h2>
        <p class="dialog__summary">
          将按当前筛选条件向今日（{{ statDate }}）未完成签到或签退的 <b>{{ targets.length }}</b> 名学生发送系统提醒，是否继续？
        </p>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" :disabled="remindSending" @click="remindConfirmVisible = false">取消</button>
          <button class="button button--primary" type="button" :disabled="remindSending" @click="confirmRemind">
            <LoadingSpinner v-if="remindSending" :size="16" />
            <Send v-else :size="16" />
            {{ remindSending ? '正在发送' : '发送提醒' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 当日打卡明细弹窗 -->
    <div v-if="detailVisible" class="dialog-backdrop" @click.self="detailVisible = false">
      <div class="dialog surface dialog--wide">
        <h2>当日打卡明细</h2>
        <div class="detail-info">
          <div class="detail-info__row"><span>学生</span><b>{{ detailRow?.studentName }}</b></div>
          <div class="detail-info__row"><span>学号</span><b>{{ detailRow?.studentAccount }}</b></div>
          <div class="detail-info__row"><span>班级</span><b>{{ detailRow?.className }}</b></div>
          <div class="detail-info__row"><span>项目 / 单位</span><b>{{ detailRow?.internshipName }}<template v-if="detailRow?.companyName"> · {{ detailRow.companyName }}</template></b></div>
          <div class="detail-info__row"><span>出勤状态</span><b>{{ statusText(detailRow) }}</b></div>
        </div>
        <div v-if="detailLoading" class="loading-panel loading-panel--short">
          <LoadingSpinner :size="22" />
          <span>正在加载打卡记录</span>
        </div>
        <template v-else>
          <div v-if="detailRecords.length" class="detail-list">
            <div v-for="rec in detailRecords" :key="rec.id" class="detail-item">
              <span class="detail-type" :class="Number(rec.signType) === 1 ? 'detail-type--in' : 'detail-type--out'">
                {{ Number(rec.signType) === 1 ? '签到' : '签退' }}
              </span>
              <div class="detail-item__body">
                <span class="detail-item__addr">{{ rec.address || '—' }}</span>
                <span class="detail-item__time">{{ rec.createTime }}</span>
              </div>
              <a
                v-if="rec.imgId"
                class="detail-item__photo"
                :href="`${apiBaseUrl}/common/minio/file/${rec.imgId}`"
                target="_blank"
                rel="noopener noreferrer"
              >查看照片</a>
              <span v-else class="detail-item__nophoto">无照片</span>
            </div>
          </div>
          <div v-else class="list-empty">
            <p>当日没有已通过的打卡记录</p>
          </div>
        </template>
        <div class="dialog__actions">
          <button class="button button--secondary" type="button" @click="detailVisible = false">关闭</button>
        </div>
      </div>
    </div>

    <MobileNav />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import {
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  RefreshCw,
  Send,
  SlidersHorizontal,
  UserSearch
} from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import {
  API_BASE_URL,
  exportManagedInternships,
  getCounselorClasses,
  getSignAttendanceDetails,
  getSignAttendanceStats,
  getSignRemindTargets,
  getTeacherProjects,
  sendSignRemind
} from '@/services/api'
import { useNotifier } from '@/services/notifier'
import { getStoredStudent, isCounselorUser, isSchoolTeacherUser } from '@/services/storage'

const { showToast } = useNotifier()

const student = ref(getStoredStudent() || {})
const todayStr = new Date().toLocaleDateString('sv-SE') // yyyy-MM-dd（本地时区）
const statDate = ref(todayStr)
const studentName = ref('')
const studentAccount = ref('')
const statusTab = ref('ALL') // ALL / SIGNED / NONE
const page = ref(1)
const size = 20
const total = ref(0)
const pageTab = ref('stats') // stats / remind
const filtersOpen = ref(false)
const viewRole = ref('')
const classId = ref('')
const internshipId = ref('')

const initialLoading = ref(true)
const listLoading = ref(false)
const remindLoading = ref(false)
const remindSending = ref(false)
const remindConfirmVisible = ref(false)
const exporting = ref(false)

const classOptions = ref([])
const projectOptions = ref([])
const rows = ref([])
const summary = ref({ total: 0, full: 0, partial: 0, none: 0 })
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / size)))
const detailVisible = ref(false)
const detailRow = ref(null)
const detailRecords = ref([])
const detailLoading = ref(false)
const targets = ref([])
const targetsMissingPhone = ref(0)
const remindLoadedFor = ref('')

const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})
const isCounselor = computed(() => viewRole.value === 'COUNSELOR')
const isSchoolTeacher = computed(() => viewRole.value === 'SCHOOL_TEACHER')
// 身份类别是辅导员但没绑班级时：身份卡仍显示「辅导员」，空状态指向「班级对应」配置而非「未识别」
const isCounselorJob = computed(() => isCounselorUser(student.value))
const showRoleSwitch = computed(() => classOptions.value.length > 0 && canSchoolTeacherJob.value)
// 身份类别是辅导员但没绑班级时，身份卡仍显示「辅导员」（与下方「暂无关联班级」提示一致），不算未识别
const roleLabel = computed(() => {
  if (isCounselor.value || isCounselorJob.value) return '辅导员'
  return isSchoolTeacher.value ? '指导老师' : '未识别'
})
const roleLabelClass = computed(() => {
  if (isCounselor.value || isCounselorJob.value) return 'counselor'
  return isSchoolTeacher.value ? 'teacher' : 'auto'
})
const canQuery = computed(() => (isCounselor.value ? true : isSchoolTeacher.value && internshipId.value !== ''))
const cannotQueryTip = computed(() => {
  if (isSchoolTeacher.value) {
    return projectOptions.value.length ? '请先选择本人指导的实习项目' : '当前账号暂无指导的实习项目（仅统计审核已通过的项目）'
  }
  return ''
})
const canRemind = computed(() => canQuery.value && statDate.value === todayStr)
const remindDisabledTip = computed(() => {
  if (!canQuery.value) return cannotQueryTip.value
  if (statDate.value !== todayStr) return '仅可提醒当天未打卡学生'
  return ''
})

const canSchoolTeacherJob = computed(() => isSchoolTeacherUser(student.value))

function buildSearchKey() {
  const searchKey = { statDate: statDate.value }
  if (viewRole.value) searchKey.viewRole = viewRole.value
  if (isCounselor.value) {
    if (classId.value !== '' && classId.value != null) searchKey.classId = classId.value
  } else if (internshipId.value !== '' && internshipId.value != null) {
    searchKey.internshipId = internshipId.value
  }
  if (studentName.value.trim()) searchKey.studentName = studentName.value.trim()
  if (studentAccount.value.trim()) searchKey.studentAccount = studentAccount.value.trim()
  if (statusTab.value === 'SIGNED') searchKey.signStatus = 'FULL,PARTIAL'
  else if (statusTab.value === 'NONE') searchKey.signStatus = 'NONE'
  return searchKey
}

async function load() {
  if (!canQuery.value) return
  listLoading.value = true
  try {
    const data = await getSignAttendanceStats({ ...buildSearchKey(), page: page.value, size })
    rows.value = Array.isArray(data?.data?.content) ? data.data.content : []
    total.value = Number(data?.data?.page?.totalElements ?? rows.value.length) || 0
    summary.value = data?.data?.summary || { total: rows.value.length, full: 0, partial: 0, none: 0 }
    if (page.value > totalPages.value && total.value > 0) {
      page.value = totalPages.value
      await load()
    }
  } catch (error) {
    showToast(error.message || '获取打卡统计失败', 'error')
  } finally {
    listLoading.value = false
  }
}

function switchTab(tab) {
  if (statusTab.value === tab) return
  statusTab.value = tab
  page.value = 1
  load()
}

function goPage(target) {
  if (target < 1 || target > totalPages.value || target === page.value) return
  page.value = target
  load()
}

async function openDetail(row) {
  detailRow.value = row
  detailVisible.value = true
  detailLoading.value = true
  detailRecords.value = []
  try {
    const searchKey = {
      ...buildSearchKey(),
      studentId: row.studentId,
      stuInternshipId: row.stuInternshipId,
    }
    const data = await getSignAttendanceDetails(searchKey)
    detailRecords.value = Array.isArray(data?.data?.content) ? data.data.content : []
  } catch (error) {
    showToast(error.message || '获取打卡明细失败', 'error')
  } finally {
    detailLoading.value = false
  }
}

async function loadCounselorClasses() {
  try {
    const list = await getCounselorClasses(student.value.id)
    classOptions.value = (list || [])
      .filter(item => item.classId != null)
      .map(item => ({ classId: item.classId, className: item.className || `班级 #${item.classId}` }))
  } catch {
    classOptions.value = []
  }
}

async function loadProjects() {
  try {
    const list = await getTeacherProjects(student.value.id)
    projectOptions.value = (list || []).filter(item => item.internshipId != null && (item.isAllVerified === true || item.isAllVerified == null))
    if (projectOptions.value.length === 1) internshipId.value = projectOptions.value[0].internshipId
  } catch {
    projectOptions.value = []
  }
}

function switchRole(role) {
  if (viewRole.value === role) return
  viewRole.value = role
  classId.value = ''
  internshipId.value = ''
  if (role === 'SCHOOL_TEACHER') loadProjects()
  load()
}

function statusClass(status) {
  const code = String(status || '').toUpperCase()
  if (code === 'FULL') return 'ok'
  if (code === 'PARTIAL') return 'warn'
  return 'bad'
}

function statusText(row) {
  const code = String(row?.signStatus || '').toUpperCase()
  if (code === 'FULL') return row.signOutRequired === false ? '已签到（无需签退）' : '签到签退齐全'
  if (code === 'PARTIAL') return '签到签退缺一'
  return '未打卡'
}

function formatTime(value) {
  return String(value).slice(11, 19) || value
}

const filterSummary = computed(() => {
  const parts = []
  if (showRoleSwitch.value) parts.push(viewRole.value === 'COUNSELOR' ? '辅导员' : '指导老师')
  if (isCounselor.value) {
    const cls = classOptions.value.find((c) => String(c.classId) === String(classId.value))
    parts.push(cls ? cls.className : '全部所辖班级')
  }
  if (isSchoolTeacher.value) {
    const proj = projectOptions.value.find((p) => String(p.internshipId) === String(internshipId.value))
    parts.push(proj ? proj.internshipName : '未选实习项目')
  }
  parts.push(`日期 ${statDate.value}`)
  if (studentName.value.trim()) parts.push(`姓名 ${studentName.value.trim()}`)
  if (studentAccount.value.trim()) parts.push(`学号 ${studentAccount.value.trim()}`)
  return parts.join(' · ')
})

function switchPageTab(tab) {
  if (pageTab.value === tab) return
  pageTab.value = tab
  if (tab === 'remind') loadRemindTargets()
}

/** 加载未打卡名单（进入提醒页签或手动刷新时）。 */
async function loadRemindTargets() {
  if (!canQuery.value) return
  remindLoading.value = true
  try {
    const data = await getSignRemindTargets(buildSearchKey())
    targets.value = Array.isArray(data?.data?.content) ? data.data.content : []
    targetsMissingPhone.value = Number(data?.data?.missingPhone) || 0
    remindLoadedFor.value = `${statDate.value}|${studentName.value}|${studentAccount.value}|${classId.value}|${internshipId.value}`
  } catch (error) {
    showToast(error.message || '获取未打卡名单失败', 'error')
  } finally {
    remindLoading.value = false
  }
}

/** 点击「发送系统提醒」先弹确认，避免手机上误触；与 PC 端 StuSignAudit 一致。 */
function askRemind() {
  if (!targets.value.length || !canRemind.value) return
  remindConfirmVisible.value = true
}

async function confirmRemind() {
  if (!targets.value.length) return
  remindSending.value = true
  try {
    const data = await sendSignRemind(buildSearchKey())
    remindConfirmVisible.value = false
    const count = Number(data?.receiverCount) || 0
    const skipped = Number(data?.skippedNoAccount) || 0
    const parts = [`目标 ${count} 人`]
    if (skipped > 0) parts.push(`跳过无账号 ${skipped} 人`)
    if (data?.sent === true) {
      showToast(`提醒已发送：${parts.join('，')}`, 'success')
    } else if (data?.dryRun === true) {
      showToast(`提醒已预览（未实际发送）：${parts.join('，')}`, 'success', 3200)
    } else {
      showToast(`提醒处理完成：${parts.join('，')}`, 'success')
    }
    loadRemindTargets()
  } catch (error) {
    showToast(error.message || '发送提醒失败', 'error')
  } finally {
    remindSending.value = false
  }
}

/** 导出本人管理的实习信息（xlsx）：辅导员导出所辖班级、指导老师导出所指导学生，范围由后端裁剪。 */
async function handleExport() {
  if (!canQuery.value || exporting.value) return
  exporting.value = true
  try {
    const blob = await exportManagedInternships(viewRole.value)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `实习信息_${roleLabel.value}_${todayStr}.xlsx`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    showToast('导出成功，已开始下载', 'success')
  } catch (error) {
    showToast(error.message || '导出失败', 'error')
  } finally {
    exporting.value = false
  }
}

onMounted(async () => {
  initialLoading.value = true
  await loadCounselorClasses()
  const counselorBound = classOptions.value.length > 0
  if (counselorBound) {
    viewRole.value = 'COUNSELOR'
  } else if (canSchoolTeacherJob.value) {
    viewRole.value = 'SCHOOL_TEACHER'
    await loadProjects()
  }
  await load()
  initialLoading.value = false
})
</script>

<style scoped>
.teacher-page { position: relative; }

.overview {
  display: flex;
  min-height: 130px;
  padding: 24px 28px;
  align-items: center;
  justify-content: space-between;
  background: #fff;
}

.overview__eyebrow { color: var(--primary); font-size: 13px; font-weight: 650; }
.overview h1 { margin-top: 7px; font-size: 24px; }
.overview__student { margin-top: 8px; color: var(--muted); font-size: 14px; }

.overview__role {
  display: flex;
  min-width: 132px;
  padding: 14px 16px;
  flex-direction: column;
  border-radius: 7px;
  border: 1px solid #f1d6ae;
  background: #fff8ed;
  color: #9a520b;
}
.overview__role--counselor { border-color: #c9d8f5; background: #eef4ff; color: #1d54b0; }
.overview__role--teacher { border-color: #bfe1d5; background: #eefaf6; color: #0e7252; }
.overview__role span { font-size: 12px; font-weight: 650; }
.overview__role strong { margin-top: 4px; font-size: 15px; }

.overview, .filters, .summary, .list { padding: 22px; }
.filters, .summary, .list { margin-top: 16px; }

.filter-grid { display: grid; gap: 14px 18px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }

.filter-item { display: flex; flex-direction: column; gap: 6px; }
.filter-label { color: #344156; font-size: 13px; font-weight: 650; }

.select {
  min-height: 42px;
  padding: 0 12px;
  border: 1px solid #cfd7e3;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #38465a;
  font-size: 14px;
}

.role-switch { display: grid; grid-template-columns: 1fr 1fr; padding: 4px; border-radius: 7px; background: #eef2f7; }
.role-switch button {
  min-height: 36px;
  border-radius: 6px;
  background: transparent;
  color: #66758a;
  cursor: pointer;
  font-size: 13px;
}
.role-switch button.active { background: #fff; box-shadow: 0 2px 8px rgba(39, 57, 82, 0.1); color: var(--primary); font-weight: 650; }

.filter-actions { display: flex; margin-top: 16px; align-items: center; gap: 10px; }
.filter-hint { margin-top: 12px; color: var(--muted); font-size: 12px; }

.summary { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
.summary-item {
  display: flex;
  padding: 14px 16px;
  flex-direction: column;
  border-radius: 7px;
  background: #f6f8fb;
}
.summary-item strong { font-size: 22px; color: #27394f; }
.summary-item span { margin-top: 4px; color: var(--muted); font-size: 12px; }
.summary-item--ok strong { color: #12805c; }
.summary-item--warn strong { color: #ad5a06; }
.summary-item--bad strong { color: var(--danger); }

.list-head { display: flex; align-items: center; justify-content: space-between; }
.list-head h2 { font-size: 17px; }
.list-head span { padding: 4px 9px; border-radius: 5px; background: #eef3f9; color: #607087; font-size: 12px; }

.tabs { padding: 14px 22px; margin-top: 16px; }
.status-tabs { display: grid; grid-template-columns: 1fr 1fr 1fr; padding: 4px; border-radius: 7px; background: #eef2f7; }
.status-tabs button {
  min-height: 38px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #66758a;
  cursor: pointer;
  font-size: 14px;
}
.status-tabs button.active { background: #fff; box-shadow: 0 2px 8px rgba(39, 57, 82, 0.1); color: var(--primary); font-weight: 650; }

.student-item--link { cursor: pointer; }
.student-item__chevron { margin-left: auto; color: #a9b2c0; }

.pager {
  display: flex;
  margin-top: 14px;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: #607087;
  font-size: 13px;
}
.pager button:disabled { opacity: 0.4; cursor: not-allowed; }

.list-tip { margin-top: 12px; color: var(--muted); font-size: 12px; }

.detail-info { display: grid; gap: 8px; margin-top: 10px; }
.detail-info__row { display: grid; grid-template-columns: 90px 1fr; gap: 10px; font-size: 13px; color: var(--muted); }
.detail-info__row b { color: #38465a; font-weight: 500; }

.detail-list { margin-top: 12px; }
.detail-item {
  display: flex;
  padding: 12px 0;
  align-items: flex-start;
  gap: 12px;
  border-top: 1px solid var(--line);
}
.detail-type {
  flex: 0 0 auto;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 650;
}
.detail-type--in { background: #eaf7f2; color: #12805c; }
.detail-type--out { background: #fff4e7; color: #ad5a06; }
.detail-item__body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.detail-item__addr { font-size: 13px; color: #38465a; word-break: break-word; }
.detail-item__time { color: var(--muted); font-size: 12px; }
.detail-item__photo { flex: 0 0 auto; color: var(--primary); font-size: 13px; font-weight: 650; }
.detail-item__nophoto { flex: 0 0 auto; color: #98a3b2; font-size: 12px; }

.student-list { margin-top: 14px; }
.student-item { padding: 14px 0; border-top: 1px solid var(--line); }
.student-item:first-child { border-top: 0; }
.student-item__main { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.student-item__main strong { font-size: 15px; }
.student-item__account { color: var(--muted); font-size: 13px; }

.status-tag { padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }

.student-item__meta { margin: 4px 0 0; color: #38465a; font-size: 13px; line-height: 1.5; }
.student-item__meta--gap { color: var(--muted); }
.student-item__time { margin-top: 4px; color: var(--muted); font-size: 12px; }

.list-empty {
  display: flex;
  min-height: 160px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 10px;
  color: #98a3b2;
  font-size: 13px;
}

.loading-panel {
  display: flex;
  min-height: 220px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 12px;
  color: var(--muted);
  font-size: 14px;
}
.loading-panel--short { min-height: 120px; background: none; }

/* 身份未识别的空状态：图标 + 标题 + 排查指引 */
.empty-state {
  display: flex;
  padding: 36px 22px;
  align-items: center;
  flex-direction: column;
  gap: 10px;
  text-align: center;
  color: #98a3b2;
}
.empty-state h2 { margin-top: 4px; color: #38465a; font-size: 16px; }
.empty-state p { max-width: 420px; margin: 0; color: var(--muted); font-size: 13px; line-height: 1.7; }

.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  padding: 20px;
  align-items: center;
  justify-content: center;
  background: rgba(15, 30, 52, 0.45);
}

.dialog { width: min(560px, 100%); max-height: 86vh; overflow: auto; padding: 22px; }
.dialog h2 { font-size: 17px; }
.dialog__summary { margin-top: 8px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.dialog__summary b { color: #38465a; font-size: 15px; }
/* 确认弹窗比明细弹窗窄，手机上按钮等宽铺满 */
.dialog--confirm { width: min(400px, 100%); }
.dialog--confirm .dialog__actions button { flex: 1 1 0; }

.target-list { margin-top: 12px; }
.target-item { display: flex; padding: 12px 0; align-items: center; gap: 12px; border-top: 1px solid var(--line); }
.target-item__index {
  display: grid;
  width: 26px;
  height: 26px;
  flex: 0 0 26px;
  place-items: center;
  border-radius: 50%;
  background: #eef3f9;
  color: #607087;
  font-size: 12px;
}
.target-item__body { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.target-item__body strong { font-size: 14px; }
.target-item__body span { margin-top: 2px; color: var(--muted); font-size: 12px; }
.target-item__phone { flex: 0 0 auto; color: var(--primary); font-size: 14px; font-weight: 650; }
.target-item__phone--missing { color: #98a3b2; font-weight: 400; }

.dialog__actions { display: flex; margin-top: 16px; justify-content: flex-end; gap: 10px; }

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

/* 筛选收纳：默认一行摘要，点开展开 */
.filter-toggle {
  display: flex;
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  align-items: center;
  gap: 8px;
  border: 1px solid #cfd7e3;
  border-radius: 7px;
  background: #f7f9fc;
  color: #38465a;
  cursor: pointer;
  font-size: 13px;
  text-align: left;
}
.filter-toggle__summary { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.filter-toggle__chevron { flex: 0 0 auto; color: #7f8ca0; transition: transform 0.15s; }
.filter-toggle__chevron.open { transform: rotate(180deg); }
.filters .filter-grid, .filters .filter-actions { margin-top: 12px; }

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
.action-bar__main:disabled { opacity: 0.5; }

/* 提醒页签 */
.remind-panel { padding: 20px; }
.remind-hint { margin: 8px 0 4px; color: var(--muted); font-size: 13px; line-height: 1.6; }
.target-list { margin-top: 10px; }
.target-item {
  display: flex;
  padding: 12px 0;
  align-items: center;
  gap: 12px;
  border-top: 1px solid var(--line);
}
.target-item__index {
  display: grid;
  width: 26px;
  height: 26px;
  flex: 0 0 26px;
  place-items: center;
  border-radius: 50%;
  background: #eef3f9;
  color: #607087;
  font-size: 12px;
}
.target-item__body { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.target-item__body strong { font-size: 14px; }
.target-item__body span { margin-top: 2px; color: var(--muted); font-size: 12px; }
.target-item__phone { flex: 0 0 auto; color: var(--primary); font-size: 14px; font-weight: 650; }
.target-item__phone--missing { color: #98a3b2; font-weight: 400; }

/* 提醒页签有吸底栏，预留空间 */
.teacher-page--remind { padding-bottom: calc(140px + env(safe-area-inset-bottom)); }

@media (max-width: 560px) {
  .overview, .filters, .tabs, .summary, .list, .remind-panel { padding: 16px; }
  .overview h1 { font-size: 21px; }
  .overview__role { min-width: 0; }
  .filter-grid { grid-template-columns: 1fr; }
  .filter-actions button { flex: 1 1 0; white-space: nowrap; }
  .dialog-backdrop { padding: 12px; }
  .dialog { padding: 16px; }
  .dialog__actions button { flex: 1 1 0; }
}
</style>
