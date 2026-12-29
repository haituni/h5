// 审核模块通用纯函数（与 PC 端 utils/verify.js、useVerifyFilter 保持一致），供请假等审核类页面复用。
import {
  AUDIT_STATUS,
  AUDIT_STATUS_NAME,
  LEAVE_PROCESS_NAME,
  SYSTEM_AUTO_PASS,
  VERIFY_ROLE_NAME_FIELDS
} from './constants'

const num = (v) => {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) ? null : n
}

/** 兼容三种列表返回：数组 / Page.content / records。 */
export function normalizeList(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.content)) return data.content
  if (Array.isArray(data?.records)) return data.records
  return []
}

/** verifyUserId 形如 "12|14|17"（管道分隔）。后端 LIKE 会误匹配（3 命中 33），必须前端精确匹配。 */
export function isUserIdInVerifyUserId(verifyUserId, userId) {
  if (!verifyUserId || !userId) return false
  return String(verifyUserId).split('|').filter((id) => id !== '').includes(String(userId))
}

/** 审核行按业务 id 分组并保持 verifyProcessId 升序；每个业务记录以最后一行为当前状态。 */
export function groupFlows(rows, keyOf = (row) => row?.leaveId) {
  const map = new Map()
  for (const row of rows || []) {
    const id = num(keyOf(row))
    if (!id) continue
    if (!map.has(id)) map.set(id, [])
    map.get(id).push(row)
  }
  for (const list of map.values()) {
    list.sort((a, b) => (num(a.verifyProcessId) ?? num(a.id) ?? 0) - (num(b.verifyProcessId) ?? num(b.id) ?? 0))
  }
  return map
}

/**
 * 审核人可见性（PC 端 useVerifyFilter.clientFilterFn）：
 * - 待审核 / 审核不通过：当前用户在 verifyUserId 中才显示
 * - 已通过：仅最终级审核人可见（用于退回）
 * - 退回：仅创建人可见（学生端），审核人不可见
 * - 系统自动通过的行不显示
 */
export function isVisibleToVerifier(row, userId) {
  if (!row) return false
  if (String(row.reason || '').includes(SYSTEM_AUTO_PASS)) return false
  const status = num(row.isAudit)
  if (status === AUDIT_STATUS.SUBMIT || status === AUDIT_STATUS.NOTPASS || status === AUDIT_STATUS.PASS) {
    return isUserIdInVerifyUserId(row.verifyUserId, userId)
  }
  return false
}

export function auditStatusText(isAudit) {
  return AUDIT_STATUS_NAME[num(isAudit)] || '—'
}

export function auditStatusClass(isAudit) {
  const code = num(isAudit)
  if (code === AUDIT_STATUS.PASS) return 'ok'
  if (code === AUDIT_STATUS.NOTPASS) return 'bad'
  return 'warn'
}

// ── 实习日志（与 PC 端 utils/verify.js 一致）──
/**
 * 日志状态文字：未提交 / 退回 / 审核通过 / 待审核 / 审核不通过。
 * 被老师退回时后端会把 submit 置回 false，这里仍优先显示「退回」，与未写过的期次区分开。
 */
export function diaryStatusText(diary) {
  if (!diary) return '未提交'
  const status = num(diary.isAudit)
  if (status === AUDIT_STATUS.BACK) return '退回'
  if (diary.submit !== true) return '未提交'
  if (diary.isAllVerified === true) return AUDIT_STATUS_NAME[AUDIT_STATUS.PASS]
  return AUDIT_STATUS_NAME[status] || '—'
}

export function diaryStatusClass(diary) {
  if (!diary) return 'none'
  const status = num(diary.isAudit)
  if (status === AUDIT_STATUS.BACK) return 'back'
  if (diary.submit !== true) return 'none'
  if (diary.isAllVerified === true) return 'ok'
  if (status === AUDIT_STATUS.NOTPASS) return 'bad'
  return 'warn'
}

/** 草稿或被老师退回：可编辑 / 重新提交。 */
export function canResubmitDiary(diary) {
  if (!diary) return true
  return diary.submit === false || num(diary.isAudit) === AUDIT_STATUS.BACK
}

/** 已提交且未退回：只能查看。 */
export function canViewDiary(diary) {
  return !!diary && diary.submit === true && num(diary.isAudit) !== AUDIT_STATUS.BACK
}

/** 老师端：待批阅。 */
export function canReviewDiary(diary) {
  return diary?.submit === true && num(diary.isAudit) === AUDIT_STATUS.SUBMIT
}

/** 日志总成绩（全部级别通过后才计算），无成绩返回空串。 */
export function diaryScore(diary) {
  const score = num(diary?.totalScore ?? diary?.score)
  return score == null ? '' : String(score)
}

/** 流程配置是否为请假流程（与后端 looksLikeLeaveProcess 一致：编码含 LEAVE/ABSENCE/VACATION 或名称含「请假」）。 */
export function isLeaveProcess(process) {
  const code = String(process?.processTypeCode || '').toUpperCase()
  if (/LEAVE|ABSENCE|VACATION/.test(code)) return true
  return String(process?.processTypeName || '').includes(LEAVE_PROCESS_NAME)
}

/** 流程当前是否在开放期内（startTime <= now <= endTime），缺时间的流程视为长期开放。 */
export function isProcessOpen(process, now = new Date()) {
  const start = parseDateTime(process?.startTime)
  const end = parseDateTime(process?.endTime)
  if (start && now < start) return false
  if (end && now > end) return false
  return true
}

/**
 * 审核行所属级别名称：优先视图自带的 verifyTypeName / currentRoleName，
 * 否则按「之前已通过的行数 + 1」推算级别，取流程配置（或审核行自身）对应级别的角色名。
 */
export function flowLevelLabel(row, index, flows, process) {
  if (row?.verifyTypeName) return row.verifyTypeName
  if (row?.currentRoleName) return row.currentRoleName
  const passed = (flows || []).slice(0, index).filter((r) => num(r.isAudit) === AUDIT_STATUS.PASS).length
  const field = VERIFY_ROLE_NAME_FIELDS[passed]
  const roleName = process?.[field] ?? row?.[field]
  return roleName ? `${roleName}审核` : `第 ${passed + 1} 级审核`
}

/** 解析后端时间（"2026-12-30 08:00:00" / ISO / Date）为本地 Date，解析失败返回 null。 */
export function parseDateTime(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? null : date
}

/** 展示用时间：yyyy-MM-dd HH:mm */
export function formatDateTime(value) {
  const date = parseDateTime(value)
  if (!date) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 展示用日期：yyyy-MM-dd */
export function formatDate(value) {
  return formatDateTime(value).slice(0, 10)
}

/** 请假时长：「2 天 10 小时」「10 小时」「30 分钟」；不足一分钟按「不足 1 分钟」。 */
export function durationText(start, end) {
  const s = parseDateTime(start)
  const e = parseDateTime(end)
  if (!s || !e || e <= s) return ''
  const minutes = Math.round((e - s) / 60000)
  if (minutes < 1) return '不足 1 分钟'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const rest = minutes % 60
  const parts = []
  if (days) parts.push(`${days} 天`)
  if (hours) parts.push(`${hours} 小时`)
  if (!days && rest) parts.push(`${rest} 分钟`)
  return `共 ${parts.join(' ')}`
}

/** 后端时间 → datetime-local 输入框的值（yyyy-MM-ddTHH:mm）。 */
export function toDatetimeLocalValue(value) {
  const date = parseDateTime(value)
  if (!date) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** datetime-local 输入框的值 → 后端 LocalDateTime 格式（yyyy-MM-dd HH:mm:ss）。 */
export function toApiDateTime(value) {
  if (!value) return ''
  const date = parseDateTime(value)
  if (!date) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`
}
