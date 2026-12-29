// 学生未读通知数：顶栏铃铛角标与收件箱共用，已读 / 收到新通知后刷新。
import { ref } from 'vue'
import { getUnreadNoticeCount } from './api'

export const unreadNoticeCount = ref(0)

export async function refreshUnreadNoticeCount() {
  try {
    const data = await getUnreadNoticeCount()
    unreadNoticeCount.value = Number(data?.count) || 0
  } catch {
    // 角标拉取失败不打扰用户，保留上次数量
  }
}

export function decreaseUnreadNoticeCount(count = 1) {
  unreadNoticeCount.value = Math.max(0, unreadNoticeCount.value - count)
}
