<template>
  <view class="page">
    <view class="topbar">
      <view class="topbar-content">
        <text class="system-name">学校实训系统</text>
        <text class="student-name">{{ student.name }} · {{ student.studentNo }}</text>
      </view>
    </view>

    <view class="main">
      <view class="heading">
        <view>
          <text class="greeting">今日实训打卡</text>
          <text class="date">{{ dateText }}</text>
        </view>
        <view class="status-badge">{{ todayStatus }}</view>
      </view>

      <view class="post-card">
        <text class="section-label">当前实训岗位</text>
        <picker v-if="posts.length > 1" mode="selector" :range="postColumns" @change="selectPost">
          <van-cell title="实训岗位" :value="postLabel" :border="false" is-link />
        </picker>
        <van-cell v-else title="实训岗位" :value="postLabel" :border="false" />
      </view>

      <view v-if="currentPost" class="card">
        <view class="section-header">
          <text class="section-title">打卡信息</text>
          <text class="process">{{ processText }}</text>
        </view>

        <view v-if="processMessage" class="warning">{{ processMessage }}</view>

        <view class="form-section">
          <text class="field-label">打卡类型</text>
          <view class="radio-wrap">
            <view class="sign-switch">
              <view class="sign-option" :class="{ active: signType === 1, disabled: isDuplicate(1) }" @click="selectSignType(1)">签到</view>
              <view class="sign-option" :class="{ active: signType === 2, disabled: isDuplicate(2) || !hasSignedIn }" @click="selectSignType(2)">签退</view>
            </view>
          </view>
        </view>

        <view class="form-section">
          <view class="field-head">
            <text class="field-label">定位地址</text>
            <van-button size="small" type="default" :loading="locationLoading" @click="getLocation">重新定位</van-button>
          </view>
          <view class="location-box">
            <view class="location-dot"></view>
            <text class="location-text">{{ address || '点击右上方按钮获取当前位置' }}</text>
          </view>
        </view>

        <view class="form-section photo-section">
          <text class="field-label">现场照片</text>
          <view class="photo-row">
            <image v-if="photoPath" :src="photoPath" mode="aspectFill" class="photo" />
            <view v-else class="photo-placeholder">
              <view class="camera-icon"></view>
              <text>暂无照片</text>
            </view>
            <view class="photo-action">
              <text class="photo-tip">请上传清晰的实训现场照片</text>
              <view class="photo-buttons">
                <van-button size="small" type="default" @click="choosePhoto">选择照片</van-button>
                <van-button v-if="photoPath" size="small" type="danger" plain @click="clearPhoto">移除</van-button>
              </view>
            </view>
          </view>
        </view>

        <van-button block round type="primary" color="#2563eb" :loading="loading" :disabled="!canSubmit" @click="submit">
          提交{{ signType === 1 ? '签到' : '签退' }}
        </van-button>
      </view>

      <view v-else class="empty">
        <view class="empty-icon">!</view>
        <text class="empty-title">暂无可用岗位</text>
        <text class="empty-desc">请先完成实训岗位审核</text>
      </view>

      <view class="history-section">
        <view class="history-head">
          <text class="history-title">今日记录</text>
          <text class="record-count">{{ todayRecords.length }} 条</text>
        </view>
        <view v-if="todayRecords.length">
          <view v-for="record in todayRecords" :key="record.id || record.relationId" class="history-row">
            <view class="record-type" :class="Number(record.signType || record.type) === 1 ? 'record-in' : 'record-out'">
              {{ Number(record.signType || record.type) === 1 ? '签' : '退' }}
            </view>
            <view class="record-content">
              <text class="record-name">{{ Number(record.signType || record.type) === 1 ? '签到' : '签退' }}</text>
              <text class="record-time">{{ record.createTime || '—' }}</text>
            </view>
            <text class="record-status">{{ getAuditStatusText(record.isAudit) }}</text>
          </view>
        </view>
        <view v-else class="history-empty">今天还没有打卡记录</view>
      </view>
    </view>

    <van-tabbar :active="0" active-color="#2563eb" inactive-color="#8491a4" :placeholder="true" :safe-area-inset-bottom="true">
      <van-tabbar-item icon="clock-o">打卡</van-tabbar-item>
      <van-tabbar-item icon="user-o" url="/pages/profile/profile">个人</van-tabbar-item>
    </van-tabbar>
  </view>
</template>

<script>
import { getStudentPosts, getSignRecords, getSignProcess, saveMainSign, uploadSignPhoto, updateMainSignImage, updateSignAuditStatus, submitSignAudit } from '@/utils/request.js'

const roleFields = ['verifyFirstRoleId', 'verifyFirstRoleName', 'verifySecondRoleId', 'verifySecondRoleName', 'verifyThirdRoleId', 'verifyThirdRoleName', 'verifyFourthRoleId', 'verifyFourthRoleName', 'verifyFifthRoleId', 'verifyFifthRoleName']
const backRecord = row => [-1, 3].includes(Number(row?.isAudit))
const recordDateIsToday = row => {
  const value = row.createTime ?? row.create_time
  if (!value) return false
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return false
  const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}
const processWindowStatus = process => {
  if (!process) return 'none'
  const start = new Date(process.startTime ?? process.start_time)
  const end = new Date(process.endTime ?? process.end_time)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'missingTime'
  const now = new Date()
  if (now < start) return 'before'
  if (now > end) return 'after'
  return 'within'
}
const getRecordSignType = row => Number(row?.signType ?? row?.type ?? 0)
const postDisplayLabel = post => {
  const name = post?.internshipPostName || post?.postName || ''
  return post?.internshipName ? `${post.internshipName} — ${name}` : name || `岗位 #${post?.relationId}`
}
const auditStatusNames = { '-1': '待提交', 0: '待审核', 1: '审核通过', 2: '审核不通过', 3: '审核退回' }
const recordBelongsToPost = (row, post) => Number(row?.stuInternshipId ?? row?.stu_internship_id) === Number(post?.relationId)
const resolveMainSignId = row => row?.relationId ?? row?.id ?? row?.mainSignId
const resolveAuditId = row => row?.auditId ?? row?.id ?? row?.verifyProcessId ?? row?.mainVerifyProcessId ?? row?.mvpId
const parseUploadImageId = upload => {
  const data = upload?.data
  if (data == null) return null
  if (typeof data === 'number') return data
  if (typeof data === 'string') { const value = Number(data.split(/[,;]/)[0]?.trim()); return Number.isFinite(value) ? value : null }
  if (Array.isArray(data)) { const first = data[0]; const value = Number(first?.id ?? first); return Number.isFinite(value) ? value : null }
  const value = Number(data?.id)
  return Number.isFinite(value) ? value : null
}

export default {
  data() {
    return { student: {}, posts: [], currentPost: null, process: null, records: [], signType: 1, address: '', photoPath: '', photoId: null, loading: false, locationLoading: false, showPostPicker: false }
  },
  computed: {
    dateText() { const d = new Date(); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` },
    postColumns() {
      return this.posts.map(postDisplayLabel)
    },
    postLabel() {
      return this.currentPost
        ? postDisplayLabel(this.currentPost)
        : (this.posts.length ? '请选择岗位' : '暂无岗位')
    },
    todayRecords() { return this.records.filter(r => recordBelongsToPost(r, this.currentPost) && recordDateIsToday(r)) },
    hasSignedIn() { return this.todayRecords.some(r => getRecordSignType(r) === 1 && !backRecord(r)) },
    todayStatus() { const a = this.todayRecords.filter(r => !backRecord(r)); return `${this.hasSignedIn ? '已签到' : '未签到'} / ${a.some(r => Number(r.signType ?? r.type) === 2) ? '已签退' : '未签退'}` },
    processText() { if (!this.process) return '未配置'; return `${this.process.startTime || this.process.start_time || '—'} 至 ${this.process.endTime || this.process.end_time || '—'}` },
    processMessage() { const status = processWindowStatus(this.process); if (!this.currentPost) return '岗位需审核通过'; if (status === 'none') return '当前实习项目无需打卡'; if (status === 'missingTime') return '打卡流程未设置开始/结束时间'; if (status === 'before') return '打卡尚未开放'; if (status === 'after') return '打卡已结束'; return '' },
    canSubmit() { return !!this.currentPost && !this.processMessage && !!this.address && !!this.photoPath && !this.loading && !this.isDuplicate(this.signType) && (this.signType !== 2 || this.hasSignedIn) }
  },
  onShow() { this.student = uni.getStorageSync('student') || {}; if (!this.student.id) return uni.reLaunch({ url: '/pages/login/login' }); this.load() },
  methods: {
    async load() { try { this.posts = await getStudentPosts(this.student.id) || []; this.currentPost = this.posts.length === 1 ? this.posts[0] : null; this.process = null; this.records = []; if (this.currentPost) await this.changePost(); } catch (e) { uni.showToast({ title: e.message || '数据加载失败', icon: 'none' }) } },
    async changePost() { this.records = await getSignRecords(this.student.id, this.currentPost.relationId) || []; const internshipId = this.currentPost.internshipId ?? this.currentPost.mainInternshipId ?? this.currentPost.internship_id; const list = await getSignProcess(internshipId) || []; this.process = Array.isArray(list) ? list[0] : list; const rejected = this.todayRecords.filter(backRecord).sort((a, b) => getRecordSignType(a) === 1 && getRecordSignType(b) !== 1 ? -1 : getRecordSignType(b) === 1 && getRecordSignType(a) !== 1 ? 1 : 0); if (rejected.length && !rejected.some(r => getRecordSignType(r) === this.signType)) this.signType = getRecordSignType(rejected[0]); else if (this.isDuplicate(1) && !this.isDuplicate(2)) this.signType = 2 },
    async selectPost(event) { const index = Number(event?.detail?.value ?? event?.index); this.showPostPicker = false; this.currentPost = this.posts[index] || null; if (this.currentPost) await this.changePost() },
    getAuditStatusText(value) { return auditStatusNames[Number(value)] || '未知状态' },
    isDuplicate(type) { return this.todayRecords.some(r => recordBelongsToPost(r, this.currentPost) && Number(r.signType ?? r.type) === type && !backRecord(r)) },
    selectSignType(type) { if (type === 2 && !this.hasSignedIn) return uni.showToast({ title: '请先完成签到', icon: 'none' }); if (!this.isDuplicate(type)) this.signType = type },
    getLocation() { this.locationLoading = true; uni.getLocation({ type: 'wgs84', success: ({ latitude, longitude }) => { this.address = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`; uni.showToast({ title: '定位成功', icon: 'success' }) }, fail: err => { console.error('定位失败：', err); const message = err && err.errMsg ? err.errMsg : '请检查微信定位权限和手机定位服务'; uni.showModal({ title: '定位失败', content: message, showCancel: false }) }, complete: () => { this.locationLoading = false } }) },
    choosePhoto() { uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['camera', 'album'], success: res => { const path = res.tempFilePaths[0]; uni.getFileInfo({ filePath: path, success: info => { if (info.size / 1024 / 1024 > 5) return uni.showToast({ title: '图片大小不能超过5MB', icon: 'none' }); this.photoPath = path; this.photoId = null }, fail: () => uni.showToast({ title: '读取图片失败', icon: 'none' }) }) } }) },
    clearPhoto() { this.photoPath = ''; this.photoId = null },
    async submit() { if (!this.currentPost) return uni.showToast({ title: '岗位需审核通过', icon: 'none' }); if (this.processMessage) return uni.showToast({ title: this.processMessage, icon: 'none' }); if (this.signType === 2 && !this.hasSignedIn) return uni.showToast({ title: '请先完成签到', icon: 'none' }); if (this.isDuplicate(this.signType)) return uni.showToast({ title: '今日同类型打卡已提交', icon: 'none' }); this.loading = true; try { const rejected = this.todayRecords.filter(backRecord).sort((a, b) => getRecordSignType(a) === 1 && getRecordSignType(b) !== 1 ? -1 : getRecordSignType(b) === 1 && getRecordSignType(a) !== 1 ? 1 : 0); const old = rejected.find(r => getRecordSignType(r) === this.signType) || rejected[0]; const effectiveSignType = old ? getRecordSignType(old) : this.signType; if (this.isDuplicate(effectiveSignType)) throw new Error(effectiveSignType === 1 ? '今日已签到，无需重复签到' : '今日已签退，无需重复签退'); const mainSignId = resolveMainSignId(old); const node = { ...(mainSignId != null && mainSignId !== '' ? { id: Number(mainSignId) } : {}), stuInternshipId: this.currentPost.relationId, studentId: this.student.id, signType: effectiveSignType, address: this.address.trim() }; roleFields.forEach(k => { if (this.process[k] != null && this.process[k] !== '') node[k] = this.process[k] }); const saved = await saveMainSign(node); const signId = saved?.id ?? saved?.nodeInfo?.id ?? saved?.data?.id ?? node.id; if (signId == null || signId === '') throw new Error('保存成功但未返回打卡编号'); const upload = await uploadSignPhoto(this.photoPath, signId); const imgId = parseUploadImageId(upload); if (imgId != null) await updateMainSignImage(signId, imgId); if (old) { const auditId = resolveAuditId(old); if (auditId != null && auditId !== '') await updateSignAuditStatus(auditId) } const internshipId = this.currentPost.internshipId ?? this.currentPost.mainInternshipId ?? this.currentPost.internship_id; try { await submitSignAudit(signId, internshipId); uni.showToast({ title: '提交成功', icon: 'success' }) } catch (auditError) { uni.showToast({ title: auditError.message || '打卡已保存，但审核提交失败，请联系管理员处理', icon: 'none' }) } this.address = ''; this.photoPath = ''; this.signType = 1; this.records = await getSignRecords(this.student.id, this.currentPost.relationId) || [] } catch (e) { uni.showToast({ title: e.message || '提交失败，请重试', icon: 'none' }) } finally { this.loading = false } }
  }
}
</script>

<style scoped>
.page { min-height: 100vh; background: #f5f7fb; color: #172033; }
.topbar { padding: 88rpx 32rpx 72rpx; background: linear-gradient(135deg, #2563eb 0%, #4285f4 100%); color: #fff; }
.topbar-content { max-width: 686rpx; margin: 0 auto; }
.system-name, .student-name, .greeting, .date, .section-label, .section-title, .process, .field-label, .photo-tip, .empty-title, .empty-desc, .record-name, .record-time { display: block; }
.system-name { font-size: 36rpx; font-weight: 600; letter-spacing: 1rpx; }
.student-name { margin-top: 12rpx; font-size: 24rpx; opacity: .82; }
.main { position: relative; z-index: 1; margin-top: -32rpx; padding: 0 32rpx 144rpx; }
.heading { display: flex; align-items: flex-start; justify-content: space-between; padding: 32rpx; border-radius: 16rpx; background: #fff; box-shadow: 0 4rpx 20rpx rgba(35, 65, 120, .08); }
.greeting { font-size: 38rpx; font-weight: 600; line-height: 1.3; }
.date { margin-top: 10rpx; color: #8a94a6; font-size: 24rpx; }
.status-badge { flex-shrink: 0; margin-left: 20rpx; padding: 10rpx 16rpx; border-radius: 8rpx; background: #edf4ff; color: #2563eb; font-size: 22rpx; }
.post-card, .card, .history-section, .empty { margin-top: 24rpx; border-radius: 16rpx; background: #fff; box-shadow: 0 2rpx 12rpx rgba(26, 46, 82, .06); }
.post-card { padding: 24rpx 16rpx 12rpx; overflow: hidden; }
.section-label { padding: 0 16rpx 8rpx; color: #8a94a6; font-size: 22rpx; }
.card { padding: 32rpx; }
.section-header, .field-head, .history-head { display: flex; align-items: center; justify-content: space-between; }
.section-title, .history-title { font-size: 30rpx; font-weight: 600; }
.process { max-width: 400rpx; color: #8a94a6; font-size: 22rpx; text-align: right; }
.warning { margin-top: 24rpx; padding: 18rpx 20rpx; border-radius: 8rpx; background: #fff7e8; color: #d97706; font-size: 24rpx; }
.form-section { margin: 32rpx 0; padding-top: 32rpx; border-top: 1rpx solid #edf0f5; }
.field-label { color: #3b465a; font-size: 26rpx; font-weight: 500; }
.radio-wrap { margin-top: 20rpx; }
.sign-switch { display: flex; height: 80rpx; padding: 6rpx; border-radius: 12rpx; background: #f1f4f8; }
.sign-option { display: flex; flex: 1; align-items: center; justify-content: center; border-radius: 8rpx; color: #667085; font-size: 26rpx; transition: all .2s ease; }
.sign-option.active { background: #fff; color: #2563eb; font-weight: 600; box-shadow: 0 2rpx 8rpx rgba(37, 99, 235, .14); }
.sign-option.disabled { color: #c5cad3; }
.location-box { display: flex; align-items: center; min-height: 80rpx; margin-top: 20rpx; padding: 0 24rpx; border-radius: 12rpx; background: #f7f9fc; }
.location-dot { width: 14rpx; height: 14rpx; margin-right: 16rpx; border: 5rpx solid #bfdbfe; border-radius: 50%; background: #2563eb; }
.location-text { flex: 1; color: #667085; font-size: 24rpx; line-height: 1.5; word-break: break-all; }
.photo-row { display: flex; align-items: center; margin-top: 20rpx; }
.photo, .photo-placeholder { flex-shrink: 0; width: 152rpx; height: 152rpx; border-radius: 12rpx; }
.photo-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; background: #f7f9fc; color: #98a2b3; font-size: 22rpx; }
.camera-icon { position: relative; width: 44rpx; height: 32rpx; margin-bottom: 12rpx; border: 3rpx solid #98a2b3; border-radius: 6rpx; }
.camera-icon::before { content: ''; position: absolute; top: -10rpx; left: 11rpx; width: 20rpx; height: 10rpx; border-radius: 4rpx 4rpx 0 0; background: #98a2b3; }
.camera-icon::after { content: ''; position: absolute; top: 7rpx; left: 13rpx; width: 12rpx; height: 12rpx; border: 3rpx solid #98a2b3; border-radius: 50%; }
.photo-action { display: flex; flex: 1; flex-direction: column; align-items: flex-start; margin-left: 24rpx; }
.photo-tip { margin-bottom: 20rpx; color: #98a2b3; font-size: 22rpx; line-height: 1.5; }
.photo-buttons { display: flex; gap: 16rpx; align-items: center; }
.empty { display: flex; flex-direction: column; align-items: center; padding: 64rpx 32rpx; }
.empty-icon { display: flex; align-items: center; justify-content: center; width: 72rpx; height: 72rpx; border-radius: 50%; background: #edf4ff; color: #2563eb; font-size: 34rpx; font-weight: 600; }
.empty-title { margin-top: 24rpx; font-size: 28rpx; font-weight: 500; }
.empty-desc { margin-top: 8rpx; color: #98a2b3; font-size: 24rpx; }
.history-section { padding: 32rpx; }
.record-count { color: #98a2b3; font-size: 24rpx; }
.history-row { display: flex; align-items: center; margin-top: 28rpx; }
.record-type { display: flex; flex-shrink: 0; align-items: center; justify-content: center; width: 64rpx; height: 64rpx; border-radius: 16rpx; font-size: 24rpx; font-weight: 600; }
.record-in { background: #eaf2ff; color: #2563eb; }
.record-out { background: #ecfdf3; color: #16a34a; }
.record-content { flex: 1; min-width: 0; margin-left: 20rpx; }
.record-name { font-size: 26rpx; font-weight: 500; }
.record-time { margin-top: 6rpx; overflow: hidden; color: #98a2b3; font-size: 22rpx; text-overflow: ellipsis; white-space: nowrap; }
.record-status { flex-shrink: 0; margin-left: 16rpx; color: #667085; font-size: 22rpx; }
.history-empty { padding: 48rpx 0 24rpx; color: #98a2b3; font-size: 24rpx; text-align: center; }
</style>
