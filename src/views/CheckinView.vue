<template>
  <div class="page-shell">
    <AppHeader :student="student" />

    <main class="page-content checkin-page" :class="{ 'checkin-page--with-bar': pageTab === 'sign' && currentPost && !initialLoading }">
      <section class="overview surface">
        <div>
          <p class="overview__eyebrow">{{ dateText }}</p>
          <h1>今日实训打卡</h1>
          <p class="overview__student">{{ student.name }} · {{ student.studentNo }}</p>
        </div>
        <div class="overview__status" :class="{ 'overview__status--done': hasSignedIn }">
          <span>{{ hasSignedIn ? '今日已签到' : '今日未签到' }}</span>
          <strong>{{ todayStatus }}</strong>
        </div>
      </section>

      <!-- 页内页签：打卡 / 记录 -->
      <div v-if="!initialLoading" class="sub-tabs">
        <button type="button" :class="{ active: pageTab === 'sign' }" @click="pageTab = 'sign'">打卡</button>
        <button type="button" :class="{ active: pageTab === 'records' }" @click="pageTab = 'records'">
          记录<span class="sub-tabs__badge">{{ todayRecords.length + historyRecords.length }}</span>
        </button>
      </div>

      <div v-if="initialLoading" class="loading-panel surface">
        <LoadingSpinner :size="28" />
        <span>正在加载实训信息</span>
      </div>

      <template v-else>
        <!-- 页签：打卡 -->
        <div v-if="pageTab === 'sign'" class="dashboard-main">
          <section class="post-panel surface">
            <div class="section-heading">
              <div>
                <span class="section-heading__icon"><BriefcaseBusiness :size="19" /></span>
                <div>
                  <h2>当前实训岗位</h2>
                </div>
              </div>
            </div>

            <label v-if="posts.length > 1" class="select-wrap">
              <span class="sr-only">选择实训岗位</span>
              <select class="select" :value="selectedPostIndex" @change="selectPost">
                <option value="" disabled>请选择岗位</option>
                <option v-for="(post, index) in posts" :key="post.relationId || post.id || index" :value="index">
                  {{ postDisplayLabel(post) }}
                </option>
              </select>
              <ChevronDown :size="18" />
            </label>
            <div v-else class="post-value">
              <Briefcase :size="18" />
              <span>{{ postLabel }}</span>
            </div>
          </section>

          <section v-if="currentPost" class="checkin-form surface">
            <div class="section-heading section-heading--bordered">
              <div>
                <span class="section-heading__icon"><ClipboardPenLine :size="19" /></span>
                <div>
                  <h2>打卡信息</h2>
                  <p class="process-text">{{ processText }}</p>
                </div>
              </div>
            </div>

            <div v-if="processMessage" class="warning" role="status">
              <TriangleAlert :size="19" />
              <span>{{ processMessage }}</span>
            </div>

            <div class="form-section">
              <label class="form-label">打卡类型</label>
              <div class="sign-switch" :class="{ 'sign-switch--single': signInOnly }" role="group" aria-label="打卡类型">
                <button
                  type="button"
                  :class="{ active: signType === 1, disabled: isDuplicate(1) }"
                  :disabled="isDuplicate(1)"
                  @click="selectSignType(1)"
                >
                  <LogIn :size="18" />
                  签到
                  <CircleCheck v-if="isDuplicate(1)" :size="16" />
                </button>
                <button
                  v-if="!signInOnly"
                  type="button"
                  :class="{ active: signType === 2, disabled: isDuplicate(2) || !hasSignedIn }"
                  :disabled="isDuplicate(2) || !hasSignedIn"
                  @click="selectSignType(2)"
                >
                  <LogOut :size="18" />
                  签退
                  <CircleCheck v-if="isDuplicate(2)" :size="16" />
                </button>
              </div>
              <p v-if="signInOnly" class="sign-type-hint">校外实习只需签到，无需签退</p>
            </div>

            <div class="form-section">
              <div class="form-label-row">
                <label class="form-label">定位地址</label>
                <button class="button button--secondary button--small" type="button" :disabled="locationLoading" @click="getLocation">
                  <LoadingSpinner v-if="locationLoading" :size="16" />
                  <LocateFixed v-else :size="16" />
                  {{ locationLoading ? '正在定位' : '重新定位' }}
                </button>
              </div>
              <div class="location-value" :class="{ 'location-value--ready': address }">
                <MapPin :size="20" />
                <span>{{ addressDisplay }}</span>
                <a
                  v-if="mapUrl"
                  class="location-map-link"
                  :href="mapUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  查看地图
                </a>
              </div>
              <!-- 内嵌小地图：后端代理高德静态地图出图（key 不暴露在前端）；未配置 key / 出图失败时自动隐藏 -->
              <img
                v-if="mapImgUrl && miniMapVisible"
                class="location-map-img"
                :src="mapImgUrl"
                alt="打卡位置小地图"
                @error="miniMapVisible = false"
              />
            </div>

            <div class="form-section form-section--last">
              <label class="form-label">现场照片（建议上传）</label>
              <div class="photo-row">
                <div class="photo-preview">
                  <img v-if="photoPath" :src="photoPath" alt="已选择的实训现场照片" />
                  <div v-else class="photo-placeholder">
                    <Camera :size="28" />
                    <span>暂无照片</span>
                  </div>
                </div>
                <div class="photo-action">
                  <p>建议上传清晰的实训现场照片，便于老师核验</p>
                  <div class="photo-buttons">
                    <button class="button button--secondary" type="button" @click="openPhotoPicker">
                      <ImagePlus :size="17" />
                      选择照片
                    </button>
                    <button v-if="photoPath" class="button button--danger" type="button" aria-label="移除照片" @click="clearPhoto">
                      <Trash2 :size="17" />
                      移除
                    </button>
                  </div>
                  <input ref="photoInput" class="file-input" type="file" accept="image/*" @change="handlePhotoChange" />
                </div>
              </div>
            </div>
          </section>

          <section v-else class="empty-panel surface">
            <div class="empty-panel__icon"><BriefcaseBusiness :size="28" /></div>
            <h2>暂无可用岗位</h2>
            <p>{{ posts.length ? '请选择需要打卡的实训岗位' : '请先完成实训岗位审核' }}</p>
          </section>
        </div>

        <!-- 页签：记录（今日 + 历史合并，按日期分组） -->
        <section v-else class="records-panel surface">
          <div class="list-head">
            <h2>打卡记录</h2>
            <span>{{ todayRecords.length + historyRecords.length }} 条</span>
          </div>

          <div class="date-group">
            <p class="date-group__title">今天 · {{ dateTextShort }}</p>
            <div v-if="todayRecords.length" class="history-list">
              <article v-for="record in todayRecords" :key="record.id || record.relationId" class="history-item">
                <div class="history-item__icon" :class="getRecordSignType(record) === 1 ? 'history-item__icon--in' : 'history-item__icon--out'">
                  <LogIn v-if="getRecordSignType(record) === 1" :size="18" />
                  <LogOut v-else :size="18" />
                </div>
                <div class="history-item__body">
                  <strong>{{ getRecordSignType(record) === 1 ? '签到' : '签退' }}</strong>
                  <time>{{ record.createTime || '—' }}</time>
                </div>
                <span class="audit-status" :class="`audit-status--${Number(record.isAudit)}`">
                  {{ getAuditStatusText(record.isAudit) }}
                </span>
              </article>
            </div>
            <p v-else class="date-group__empty">今天还没有打卡记录</p>
          </div>

          <div v-if="historyRecords.length" class="date-group">
            <p class="date-group__title">更早</p>
            <div class="history-list">
              <article v-for="record in historyRecords" :key="`h_${record.id || record.relationId}`" class="history-item">
                <div class="history-item__icon" :class="getRecordSignType(record) === 1 ? 'history-item__icon--in' : 'history-item__icon--out'">
                  <LogIn v-if="getRecordSignType(record) === 1" :size="18" />
                  <LogOut v-else :size="18" />
                </div>
                <div class="history-item__body">
                  <strong>{{ getRecordSignType(record) === 1 ? '签到' : '签退' }}</strong>
                  <time>{{ formatHistoryDate(record.createTime) }}</time>
                </div>
                <span class="audit-status" :class="`audit-status--${Number(record.isAudit)}`">
                  {{ getAuditStatusText(record.isAudit) }}
                </span>
              </article>
            </div>
          </div>
        </section>
      </template>
    </main>

    <!-- 吸底操作栏：提交按钮随时可点 -->
    <div v-if="pageTab === 'sign' && currentPost && !initialLoading" class="action-bar">
      <div class="action-bar__status" :class="{ 'action-bar__status--ready': address }">
        <MapPin :size="15" />
        <span>{{ addressShort }}</span>
      </div>
      <button class="button button--primary action-bar__main" type="button" :disabled="!canSubmit || submitting" @click="submit">
        <LoadingSpinner v-if="submitting" :size="16" />
        <Send v-else :size="16" />
        {{ submitting ? '正在提交' : `提交${signType === 1 ? '签到' : '签退'}` }}
      </button>
    </div>

    <MobileNav />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Briefcase,
  BriefcaseBusiness,
  Camera,
  ChevronDown,
  CircleCheck,
  ClipboardPenLine,
  History,
  ImagePlus,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Send,
  Trash2,
  TriangleAlert
} from '@lucide/vue'
import AppHeader from '@/components/AppHeader.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import MobileNav from '@/components/MobileNav.vue'
import {
  API_BASE_URL,
  getGeoAddress,
  getSignProcess,
  getSignRecords,
  getStudentPosts,
  saveMainSign,
  submitSignAudit,
  updateMainSignImage,
  updateSignAuditStatus,
  uploadSignPhoto
} from '@/services/api'
import { useNotifier } from '@/services/notifier'
import { getStoredStudent } from '@/services/storage'
import { parseSignCoordinates, buildSignMapUrl } from '@/utils/geo'

const roleFields = [
  'verifyFirstRoleId', 'verifyFirstRoleName',
  'verifySecondRoleId', 'verifySecondRoleName',
  'verifyThirdRoleId', 'verifyThirdRoleName',
  'verifyFourthRoleId', 'verifyFourthRoleName',
  'verifyFifthRoleId', 'verifyFifthRoleName'
]
const auditStatusNames = { '-1': '待提交', 0: '待审核', 1: '审核通过', 2: '审核不通过', 3: '审核退回' }
const { showDialog, showConfirm, showToast } = useNotifier()

const student = ref(getStoredStudent() || {})
const posts = ref([])
const currentPost = ref(null)
const process = ref(null)
const records = ref([])
const signType = ref(1)
const address = ref('')
const photoPath = ref('')
const photoFile = ref(null)
const photoInput = ref(null)
const initialLoading = ref(true)
const locationLoading = ref(false)
const submitting = ref(false)

const dateText = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
})
const selectedPostIndex = computed(() => {
  const index = posts.value.findIndex(post => post === currentPost.value)
  return index >= 0 ? String(index) : ''
})
const postLabel = computed(() => currentPost.value
  ? postDisplayLabel(currentPost.value)
  : (posts.value.length ? '请选择岗位' : '暂无岗位'))
// 校外实习只需签到；校内实习需签到 + 签退。取不到分类（intTypeName）时保持签到/签退都可提交。
const signInOnly = computed(() => currentPost.value?.intTypeName === '校外实习')
const todayRecords = computed(() => records.value.filter(record => (
  recordBelongsToPost(record, currentPost.value) && recordDateIsToday(record)
)))
// 历史记录：同岗位下非当天的打卡记录（最新的在前）
const historyRecords = computed(() => records.value.filter(record => (
  recordBelongsToPost(record, currentPost.value) && !recordDateIsToday(record)
)).sort((a, b) => String(b.createTime ?? '').localeCompare(String(a.createTime ?? ''))))

function formatHistoryDate(value) {
  const text = String(value ?? '')
  return text.length >= 16 ? text.replace('T', ' ').slice(0, 16) : text
}
const hasSignedIn = computed(() => todayRecords.value.some(record => getRecordSignType(record) === 1 && !isReturnedRecord(record)))
// 定位结果是「纬度, 经度」时，界面上不展示裸坐标：优先展示后端转换的文字地址，其次「已获取定位」
const geoText = ref('')
let geoSeq = 0
const addressDisplay = computed(() => {
  if (!address.value) return '点击右上方按钮获取当前位置'
  if (geoText.value) return geoText.value
  return parseSignCoordinates(address.value) ? '已获取定位' : address.value
})
// 吸底操作栏上的定位状态摘要
const addressShort = computed(() => {
  if (!address.value) return '未定位'
  if (geoText.value) return geoText.value
  return '已定位'
})
const mapUrl = computed(() => buildSignMapUrl(address.value))
// 内嵌小地图：走后端代理的高德静态地图；加载失败（如未配置 key）自动隐藏
const miniMapVisible = ref(true)
const mapImgUrl = computed(() => {
  const coord = parseSignCoordinates(address.value)
  if (!coord) return ''
  return `${API_BASE_URL}/main-sign/static-map?lat=${coord.lat}&lng=${coord.lng}`
})
const pageTab = ref('sign')
const dateTextShort = computed(() => `${dateText.value}`.replace(/^(\d+)年(\d+)月(\d+)日$/, '$1-$2-$3'))
watch(address, () => {
  miniMapVisible.value = true
  if (!address.value) geoText.value = ''
})

/** 定位成功后向后端换取文字地址（失败静默，保持「已获取定位」）。 */
async function fetchGeoText() {
  const coord = parseSignCoordinates(address.value)
  if (!coord) return
  const seq = ++geoSeq
  const text = await getGeoAddress(coord.lat, coord.lng)
  if (seq === geoSeq && text && address.value) geoText.value = text
}
const todayStatus = computed(() => {
  if (signInOnly.value) return hasSignedIn.value ? '已签到，无需签退' : '未签到，只需签到'
  const effectiveRecords = todayRecords.value.filter(record => !isReturnedRecord(record))
  const hasSignedOut = effectiveRecords.some(record => getRecordSignType(record) === 2)
  return `${hasSignedIn.value ? '已签到' : '未签到'} / ${hasSignedOut ? '已签退' : '未签退'}`
})
const processText = computed(() => {
  if (!process.value) return '未配置打卡时间'
  return `${process.value.startTime || process.value.start_time || '—'} 至 ${process.value.endTime || process.value.end_time || '—'}`
})
const processMessage = computed(() => {
  const status = getProcessWindowStatus(process.value)
  if (!currentPost.value) return '岗位需审核通过'
  if (status === 'none') return '当前实习项目无需打卡'
  if (status === 'missingTime') return '打卡流程未设置开始/结束时间'
  if (status === 'before') return '打卡尚未开放'
  if (status === 'after') return '打卡已结束'
  return ''
})
const canSubmit = computed(() => Boolean(
  currentPost.value &&
  !processMessage.value &&
  address.value &&
  !submitting.value &&
  !isDuplicate(signType.value) &&
  (signType.value !== 2 || (hasSignedIn.value && !signInOnly.value))
))

function isReturnedRecord(record) {
  return [-1, 3].includes(Number(record?.isAudit))
}

function recordDateIsToday(record) {
  const value = record.createTime ?? record.create_time
  if (!value) return false
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return false
  const today = new Date()
  return date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
}

function getProcessWindowStatus(value) {
  if (!value) return 'none'
  const start = new Date(value.startTime ?? value.start_time)
  const end = new Date(value.endTime ?? value.end_time)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'missingTime'
  const now = new Date()
  if (now < start) return 'before'
  if (now > end) return 'after'
  return 'within'
}

function getRecordSignType(record) {
  return Number(record?.signType ?? record?.type ?? 0)
}

function postDisplayLabel(post) {
  const name = post?.internshipPostName || post?.postName || ''
  return post?.internshipName ? `${post.internshipName} - ${name}` : name || `岗位 #${post?.relationId}`
}

function recordBelongsToPost(record, post) {
  return Number(record?.stuInternshipId ?? record?.stu_internship_id) === Number(post?.relationId)
}

function resolveMainSignId(record) {
  return record?.relationId ?? record?.id ?? record?.mainSignId
}

function resolveAuditId(record) {
  return record?.auditId ?? record?.id ?? record?.verifyProcessId ?? record?.mainVerifyProcessId ?? record?.mvpId
}

function parseUploadImageId(upload) {
  const data = upload?.data
  if (data == null) return null
  if (typeof data === 'number') return data
  if (typeof data === 'string') {
    const value = Number(data.split(/[,;]/)[0]?.trim())
    return Number.isFinite(value) ? value : null
  }
  if (Array.isArray(data)) {
    const first = data[0]
    const value = Number(first?.id ?? first)
    return Number.isFinite(value) ? value : null
  }
  const value = Number(data?.id)
  return Number.isFinite(value) ? value : null
}

function getAuditStatusText(value) {
  return auditStatusNames[Number(value)] || '未知状态'
}

function isDuplicate(type) {
  return todayRecords.value.some(record => (
    recordBelongsToPost(record, currentPost.value) &&
    getRecordSignType(record) === type &&
    !isReturnedRecord(record)
  ))
}

function selectSignType(type) {
  if (type === 2 && !hasSignedIn.value) {
    showToast('请先完成签到', 'error')
    return
  }
  if (!isDuplicate(type)) signType.value = type
}

async function loadPostDetails() {
  if (!currentPost.value) return
  records.value = await getSignRecords(student.value.id, currentPost.value.relationId) || []
  const internshipId = currentPost.value.internshipId ?? currentPost.value.mainInternshipId ?? currentPost.value.internship_id
  const processList = await getSignProcess(internshipId) || []
  process.value = Array.isArray(processList) ? processList[0] : processList

  const returned = todayRecords.value
    .filter(isReturnedRecord)
    .sort((a, b) => getRecordSignType(a) === 1 && getRecordSignType(b) !== 1 ? -1 : getRecordSignType(b) === 1 && getRecordSignType(a) !== 1 ? 1 : 0)
  if (signInOnly.value) {
    signType.value = 1
  } else if (returned.length && !returned.some(record => getRecordSignType(record) === signType.value)) {
    signType.value = getRecordSignType(returned[0])
  } else if (isDuplicate(1) && !isDuplicate(2)) {
    signType.value = 2
  }
}

async function load() {
  initialLoading.value = true
  try {
    posts.value = await getStudentPosts(student.value.id) || []
    currentPost.value = posts.value.length === 1 ? posts.value[0] : null
    process.value = null
    records.value = []
    if (currentPost.value) await loadPostDetails()
  } catch (error) {
    showToast(error.message || '数据加载失败', 'error')
  } finally {
    initialLoading.value = false
  }
}

async function selectPost(event) {
  const index = Number(event.target.value)
  currentPost.value = posts.value[index] || null
  process.value = null
  records.value = []
  if (!currentPost.value) return
  initialLoading.value = true
  try {
    await loadPostDetails()
  } catch (error) {
    showToast(error.message || '岗位数据加载失败', 'error')
  } finally {
    initialLoading.value = false
  }
}

function getLocation() {
  if (!navigator.geolocation) {
    showDialog('定位失败', '当前浏览器不支持定位，请更换浏览器后重试。')
    return
  }

  if (!window.isSecureContext) {
    showDialog('无法申请定位', '浏览器定位需要 HTTPS。请使用 HTTPS 地址打开本页面后重试。')
    return
  }

  showConfirm('允许使用定位？', '定位信息用于提交实训打卡地址。点击允许后，浏览器会继续询问本网站的位置权限。', requestLocation)
}

function requestLocation() {
  locationLoading.value = true
  geoText.value = ''
  navigator.geolocation.getCurrentPosition(
    position => {
      address.value = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`
      showToast('定位成功', 'success')
      locationLoading.value = false
      fetchGeoText()
    },
    error => {
      const messages = {
        1: '定位权限被拒绝，请在浏览器设置中允许本网站访问位置。',
        2: '暂时无法获取当前位置，请检查设备定位服务。',
        3: '获取位置超时，请稍后重试。'
      }
      showDialog('定位失败', messages[error.code] || error.message || '请检查浏览器定位权限和设备定位服务。')
      locationLoading.value = false
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
  )
}

function openPhotoPicker() {
  photoInput.value?.click()
}

function handlePhotoChange(event) {
  const file = event.target.files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    showToast('请选择图片文件', 'error')
    event.target.value = ''
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    showToast('图片大小不能超过 5 MB', 'error')
    event.target.value = ''
    return
  }
  if (photoPath.value) URL.revokeObjectURL(photoPath.value)
  photoFile.value = file
  photoPath.value = URL.createObjectURL(file)
}

function clearPhoto() {
  if (photoPath.value) URL.revokeObjectURL(photoPath.value)
  photoPath.value = ''
  photoFile.value = null
  if (photoInput.value) photoInput.value.value = ''
}

async function submit() {
  if (!currentPost.value) return showToast('岗位需审核通过', 'error')
  if (processMessage.value) return showToast(processMessage.value, 'error')
  if (signType.value === 2 && !hasSignedIn.value) return showToast('请先完成签到', 'error')
  if (isDuplicate(signType.value)) return showToast('今日同类型打卡已提交', 'error')

  submitting.value = true
  try {
    const returned = todayRecords.value
      .filter(isReturnedRecord)
      .sort((a, b) => getRecordSignType(a) === 1 && getRecordSignType(b) !== 1 ? -1 : getRecordSignType(b) === 1 && getRecordSignType(a) !== 1 ? 1 : 0)
    const oldRecord = returned.find(record => getRecordSignType(record) === signType.value) || returned[0]
    const effectiveSignType = oldRecord ? getRecordSignType(oldRecord) : signType.value
    if (isDuplicate(effectiveSignType)) {
      throw new Error(effectiveSignType === 1 ? '今日已签到，无需重复签到' : '今日已签退，无需重复签退')
    }
    if (signInOnly.value && effectiveSignType === 2) {
      throw new Error('校外实习只需签到，无需签退')
    }

    const mainSignId = resolveMainSignId(oldRecord)
    const node = {
      ...(mainSignId != null && mainSignId !== '' ? { id: Number(mainSignId) } : {}),
      stuInternshipId: currentPost.value.relationId,
      studentId: student.value.id,
      signType: effectiveSignType,
      address: address.value.trim()
    }
    roleFields.forEach(key => {
      if (process.value[key] != null && process.value[key] !== '') node[key] = process.value[key]
    })

    const saved = await saveMainSign(node)
    const signId = saved?.id ?? saved?.nodeInfo?.id ?? saved?.data?.id ?? node.id
    if (signId == null || signId === '') throw new Error('保存成功但未返回打卡编号')

    // 照片为建议项，未选择时跳过上传
    if (photoFile.value) {
      const upload = await uploadSignPhoto(photoFile.value, signId)
      const imageId = parseUploadImageId(upload)
      if (imageId != null) await updateMainSignImage(signId, imageId)
    }
    if (oldRecord) {
      const auditId = resolveAuditId(oldRecord)
      if (auditId != null && auditId !== '') await updateSignAuditStatus(auditId)
    }

    const internshipId = currentPost.value.internshipId ?? currentPost.value.mainInternshipId ?? currentPost.value.internship_id
    let auditSubmitted = true
    try {
      await submitSignAudit(signId, internshipId, true)
    } catch (auditError) {
      auditSubmitted = false
      showToast(auditError.message || '打卡已保存，但审核提交失败，请联系管理员处理', 'error', 4200)
    }
    if (auditSubmitted) showToast('提交成功', 'success')

    address.value = ''
    clearPhoto()
    signType.value = 1
    records.value = await getSignRecords(student.value.id, currentPost.value.relationId) || []
    if (!signInOnly.value && isDuplicate(1) && !isDuplicate(2)) signType.value = 2
  } catch (error) {
    showToast(error.message || '提交失败，请重试', 'error')
  } finally {
    submitting.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => {
  if (photoPath.value) URL.revokeObjectURL(photoPath.value)
})
</script>

<style scoped>
.checkin-page { position: relative; }
/* 打卡页签有吸底操作栏，预留空间避免内容被遮挡 */
.checkin-page--with-bar { padding-bottom: calc(130px + env(safe-area-inset-bottom)); }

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
.action-bar__status--ready { color: #12805c; }
.action-bar__status span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.action-bar__main { flex: 0 0 auto; min-width: 132px; }
.action-bar__main:disabled { opacity: 0.5; }

.records-panel { padding: 20px; }
.list-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.list-head h2 { font-size: 16px; }
.list-head span { padding: 3px 9px; border-radius: 5px; background: #eef3f9; color: #607087; font-size: 12px; }

.date-group { margin-top: 14px; }
.date-group__title { margin-bottom: 6px; color: var(--primary); font-size: 13px; font-weight: 650; }
.date-group__empty { color: var(--muted); font-size: 13px; }

.overview {
  display: flex;
  min-height: 150px;
  padding: 28px 30px;
  align-items: center;
  justify-content: space-between;
  overflow: hidden;
  border: 0;
  background: #fff;
}

.overview__eyebrow {
  color: var(--primary);
  font-size: 13px;
  font-weight: 650;
}

.overview h1 {
  margin-top: 7px;
  font-size: 28px;
  line-height: 1.25;
}

.overview__student {
  margin-top: 10px;
  color: var(--muted);
  font-size: 14px;
}

.overview__status {
  display: flex;
  min-width: 172px;
  padding: 16px 18px;
  flex-direction: column;
  border: 1px solid #f1d6ae;
  border-radius: 7px;
  background: #fff8ed;
  color: #9a520b;
}

.overview__status--done {
  border-color: #bfe1d5;
  background: #eefaf6;
  color: #0e7252;
}

.overview__status span { font-size: 12px; font-weight: 650; }
.overview__status strong { margin-top: 6px; font-size: 14px; }

.loading-panel {
  display: flex;
  min-height: 260px;
  margin-top: 18px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 14px;
  color: var(--muted);
  font-size: 14px;
}

.post-panel, .checkin-form, .empty-panel { padding: 24px; }
.checkin-form, .empty-panel { margin-top: 16px; }

.section-heading > div,
.history-head {
  display: flex;
  align-items: center;
}

.section-heading__icon {
  display: grid;
  width: 38px;
  height: 38px;
  margin-right: 12px;
  place-items: center;
  border-radius: 7px;
  background: var(--primary-soft);
  color: var(--primary);
}

.section-heading h2,
.history-head h2,
.empty-panel h2 {
  font-size: 17px;
}

.section-heading p,
.history-head p {
  margin-top: 4px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}

.section-heading--bordered {
  padding-bottom: 20px;
  border-bottom: 1px solid var(--line);
}

.select-wrap {
  position: relative;
  display: block;
  margin-top: 18px;
}

.select {
  width: 100%;
  height: 46px;
  padding: 0 42px 0 14px;
  appearance: none;
  border: 1px solid #cfd7e3;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  cursor: pointer;
  font-size: 14px;
}

.select-wrap > svg {
  position: absolute;
  top: 14px;
  right: 14px;
  pointer-events: none;
  color: #7f8ca0;
}

.post-value {
  display: flex;
  min-height: 46px;
  margin-top: 18px;
  padding: 0 14px;
  align-items: center;
  border-radius: 7px;
  gap: 10px;
  background: #f6f8fb;
  color: #38465a;
  font-size: 14px;
}

.post-value svg { flex: 0 0 auto; color: var(--primary); }
.post-value span { min-width: 0; overflow-wrap: anywhere; }

.warning {
  display: flex;
  margin-top: 20px;
  padding: 12px 14px;
  align-items: center;
  border: 1px solid #f2d4a7;
  border-radius: 7px;
  gap: 10px;
  background: #fff8ed;
  color: var(--warning);
  font-size: 13px;
}

.warning svg { flex: 0 0 auto; }

.form-section {
  padding: 22px 0;
  border-bottom: 1px solid var(--line);
}

.form-section--last { border-bottom: 0; }

.form-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.form-label {
  display: block;
  color: #344156;
  font-size: 14px;
  font-weight: 650;
}

.sign-switch {
  display: grid;
  margin-top: 13px;
  padding: 4px;
  grid-template-columns: 1fr 1fr;
  border-radius: 7px;
  background: #eef2f7;
}

.sign-switch button {
  display: inline-flex;
  min-height: 42px;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  gap: 8px;
  background: transparent;
  color: #66758a;
  cursor: pointer;
  font-size: 14px;
}

.sign-switch button.active {
  background: #fff;
  box-shadow: 0 2px 8px rgba(39, 57, 82, 0.1);
  color: var(--primary);
  font-weight: 650;
}

.sign-switch button.disabled {
  cursor: not-allowed;
  color: #a9b2c0;
}

.sign-switch--single { grid-template-columns: 1fr; }

.sign-type-hint {
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
}

.button--small { min-height: 34px; padding: 0 12px; font-size: 12px; }

.location-value {
  display: flex;
  min-height: 48px;
  margin-top: 13px;
  padding: 11px 14px;
  align-items: center;
  border: 1px dashed #ccd5e1;
  border-radius: 7px;
  gap: 10px;
  background: #f7f9fc;
  color: #7b8799;
  font-size: 13px;
  word-break: break-word;
}

.location-value--ready { border-style: solid; border-color: #bad7ce; background: #f1faf7; color: #206b56; }
.location-value svg { flex: 0 0 auto; }

.location-map-link {
  margin-left: auto;
  flex: 0 0 auto;
  color: var(--primary);
  font-size: 13px;
  font-weight: 650;
}

.location-map-img {
  display: block;
  width: 100%;
  height: 150px;
  margin-top: 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  object-fit: cover;
}

.photo-row {
  display: flex;
  margin-top: 13px;
  align-items: center;
  gap: 18px;
}

.photo-preview,
.photo-placeholder,
.photo-preview img {
  width: 132px;
  height: 112px;
}

.photo-preview {
  flex: 0 0 132px;
  overflow: hidden;
  border-radius: 7px;
  background: #f4f6f9;
}

.photo-preview img { display: block; object-fit: cover; }

.photo-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 8px;
  border: 1px dashed #cbd4df;
  border-radius: 7px;
  color: #8a97a8;
  font-size: 12px;
}

.photo-action { min-width: 0; }
.photo-action p { color: var(--muted); font-size: 12px; line-height: 1.6; }
.photo-buttons { display: flex; margin-top: 14px; flex-wrap: wrap; gap: 9px; }
.file-input { position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; pointer-events: none; }

.empty-panel {
  display: flex;
  min-height: 250px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  text-align: center;
}

.empty-panel__icon {
  display: grid;
  width: 60px;
  height: 60px;
  margin-bottom: 16px;
  place-items: center;
  border-radius: 50%;
  background: #eff4fb;
  color: #6f82a0;
}

.empty-panel p { margin-top: 8px; color: var(--muted); font-size: 13px; }

.history-head { justify-content: space-between; }
.history-head > span { padding: 5px 9px; border-radius: 5px; background: #eef3f9; color: #607087; font-size: 12px; }
.history-list { margin-top: 18px; }

.history-item {
  display: flex;
  padding: 16px 0;
  align-items: center;
  border-top: 1px solid var(--line);
}

.history-item:first-child { border-top: 0; }

.history-item__icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  place-items: center;
  border-radius: 7px;
}

.history-item__icon--in { background: #eaf7f2; color: #12805c; }
.history-item__icon--out { background: #fff4e7; color: #ad5a06; }

.history-item__body {
  display: flex;
  min-width: 0;
  margin-left: 11px;
  flex: 1;
  flex-direction: column;
}

.history-item__body strong { font-size: 13px; }
.history-item__body time { margin-top: 4px; overflow: hidden; color: var(--muted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }

.audit-status {
  margin-left: 8px;
  color: #66758a;
  font-size: 11px;
  white-space: nowrap;
}

.audit-status--1 { color: var(--success); }
.audit-status--2, .audit-status--3 { color: var(--danger); }
.audit-status--0 { color: var(--warning); }


.history-empty {
  display: flex;
  min-height: 210px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 10px;
  color: #98a3b2;
  font-size: 13px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 900px) {
}

@media (max-width: 560px) {
  .overview { min-height: 0; padding: 22px 20px; align-items: flex-start; flex-direction: column; }
  .overview h1 { font-size: 23px; }
  .overview__status { width: 100%; min-width: 0; margin-top: 18px; padding: 12px 14px; }
  .post-panel, .checkin-form, .empty-panel { padding: 19px 16px; }
  .photo-row { align-items: flex-start; }
  .photo-preview, .photo-placeholder, .photo-preview img { width: 108px; height: 108px; }
  .photo-preview { flex-basis: 108px; }
  .photo-buttons { flex-direction: column; }
  .photo-buttons .button { width: 100%; }
  .process-text { max-width: 220px; overflow-wrap: anywhere; }
}

@media (max-width: 380px) {
  .photo-row { flex-direction: column; }
  .photo-preview, .photo-placeholder, .photo-preview img { width: 100%; height: 180px; }
  .photo-preview { flex-basis: auto; }
  .photo-action { width: 100%; }
}
</style>
