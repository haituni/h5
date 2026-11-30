<template>
  <view class="page">
    <view class="topbar">
      <text class="system-name">学校实训系统</text>
    </view>

    <view class="main">
      <text class="title">个人信息</text>
      <view class="avatar">{{ nameText }}</view>

      <van-cell-group inset>
        <van-cell title="姓名" :value="student.name || '学生'" />
        <van-cell title="学号" :value="student.studentNo || '-'" :border="false" />
      </van-cell-group>

      <van-button
        block
        round
        plain
        type="primary"
        color="#1677ff"
        custom-style="margin-top: 44rpx;"
        @click="logout"
      >
        退出登录
      </van-button>
    </view>

    <van-tabbar
      :active="1"
      active-color="#1677ff"
      inactive-color="#8491a4"
      :placeholder="true"
      :safe-area-inset-bottom="true"
    >
      <van-tabbar-item icon="clock-o" url="/pages/checkin/checkin">打卡</van-tabbar-item>
      <van-tabbar-item icon="user-o">个人</van-tabbar-item>
    </van-tabbar>
  </view>
</template>

<script>
import { logout } from '@/utils/request.js'

export default {
  data() {
    return { student: {} }
  },
  computed: {
    nameText() {
      return (this.student.name || '学').slice(0, 1)
    }
  },
  onShow() {
    if (!uni.getStorageSync('student')) return uni.reLaunch({ url: '/pages/login/login' })
    this.student = uni.getStorageSync('student') || {}
  },
  methods: {
    async logout() {
      try {
        await logout()
      } catch (error) {
        console.error('退出登录失败', error)
      }
      uni.reLaunch({ url: '/pages/login/login' })
    }
  }
}
</script>

<style scoped>
.page { min-height: 100vh; box-sizing: border-box; background: #f4f8ff; color: #1d2b45; }
.topbar { padding: 92rpx 48rpx 44rpx; background: #1677ff; color: #fff; }
.system-name { display: block; font-size: 36rpx; font-weight: 600; }
.main { padding: 60rpx 32rpx; }
.title { display: block; text-align: center; font-size: 44rpx; font-weight: 600; }
.avatar { width: 112rpx; height: 112rpx; margin: 42rpx auto; border-radius: 50%; background: #e7f1ff; color: #1677ff; font-size: 46rpx; font-weight: 600; text-align: center; line-height: 112rpx; }
</style>
