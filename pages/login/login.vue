<template>
  <view class="page">
    <view class="hero">
      <view class="hero-grid"></view>
      <view class="hero-content">
        <view class="hero-mark">实</view>
        <view>
          <text class="hero-title">实训管理系统</text>
          <text class="hero-subtitle">学生端</text>
        </view>
      </view>
    </view>

    <view class="content">
      <text class="title">学校实训系统</text>
      <text class="role">学生登录</text>

      <view class="form">
        <van-cell-group inset>
          <van-field
            :value="studentNo"
            label="学号"
            type="number"
            placeholder="请输入学号"
            :border="true"
            @input="onStudentNoInput"
          />
          <van-field
            :value="password"
            label="密码"
            password
            placeholder="请输入密码"
            :border="false"
            @input="onPasswordInput"
          />
        </van-cell-group>

        <van-button
          type="primary"
          block
          round
          :loading="loading"
          :disabled="loading"
          color="#1677ff"
          custom-style="margin-top: 10rpx;"
          @click="handleLogin"
        >
          登录
        </van-button>
      </view>
    </view>
  </view>
</template>

<script>
import { login } from '@/utils/request.js'

export default {
  data() {
    return { studentNo: '', password: '', loading: false }
  },
  onShow() {
    if (uni.getStorageSync('student')) uni.reLaunch({ url: '/pages/checkin/checkin' })
  },
  methods: {
    onStudentNoInput(e) {
      this.studentNo = String(e.detail ?? '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 30)
    },
    onPasswordInput(e) {
      this.password = String(e.detail ?? '').replace(/[\u4e00-\u9fa5]/g, '').replace(/\s/g, '').slice(0, 30)
    },
    async handleLogin() {
      const studentNo = String(this.studentNo).trim()
      const password = String(this.password).trim()
      if (!studentNo || !password) return uni.showToast({ title: '请输入账号和密码', icon: 'none' })
      this.loading = true
      try {
        const data = await login(studentNo, password)
        if (!data || !data.student) throw new Error('登录返回数据不完整')
        uni.setStorageSync('student', data.student)
        uni.reLaunch({ url: '/pages/checkin/checkin' })
      } catch (error) {
        uni.showToast({ title: error.message || '登录失败', icon: 'none' })
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.page { min-height: 100vh; background: #fff; color: #1d2b45; }
.hero { height: 400rpx; position: relative; overflow: hidden; background: linear-gradient(145deg, #1677ff, #5ba6ff); }
.hero::after { content: ''; position: absolute; width: 130%; height: 140rpx; background: #fff; border-radius: 50% 50% 0 0; bottom: -75rpx; left: -15%; }
.hero-grid { position: absolute; inset: 0; opacity: .18; background-image: linear-gradient(#fff 2rpx, transparent 2rpx), linear-gradient(90deg, #fff 2rpx, transparent 2rpx); background-size: 48rpx 48rpx; transform: perspective(500rpx) rotateX(58deg) scale(1.45); transform-origin: center bottom; }
.hero-content { position: relative; z-index: 1; display: flex; align-items: center; gap: 22rpx; padding: 112rpx 72rpx; color: #fff; }
.hero-mark { width: 82rpx; height: 82rpx; border: 5rpx solid #fff; border-radius: 20rpx; text-align: center; line-height: 82rpx; font-size: 48rpx; font-weight: 700; }
.hero-title { display: block; font-size: 42rpx; font-weight: 600; }
.hero-subtitle { display: block; margin-top: 10rpx; font-size: 26rpx; opacity: .9; }
.content { padding: 42rpx 0; }
.title { display: block; text-align: center; font-size: 34rpx; font-weight: 600; }
.role { display: block; margin: 38rpx 0 44rpx; text-align: center; color: #1677ff; font-size: 30rpx; }
.form { padding: 0 32rpx; }
</style>
