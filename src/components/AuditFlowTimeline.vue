<template>
  <ol class="flow">
    <li v-for="(row, index) in flows" :key="row.verifyProcessId ?? row.id ?? index" class="flow__item">
      <span class="flow__dot" :class="`flow__dot--${AUDIT_STATUS_CLASS[Number(row.isAudit)] || 'pending'}`" />
      <div class="flow__body">
        <div class="flow__head">
          <strong>{{ flowLevelLabel(row, index, flows, process) }}</strong>
          <span class="status-tag" :class="`status-tag--${auditStatusClass(row.isAudit)}`">{{ flowStatusText(row, flows) }}</span>
        </div>
        <template v-if="isDecided(row)">
          <p v-if="row.verifyUserName" class="flow__meta">审核人：{{ row.verifyUserName }}</p>
          <p v-if="row.reason" class="flow__reason">{{ row.reason }}</p>
          <p class="flow__meta flow__meta--time">{{ formatDateTime(row.updateTime || row.createTime) }}</p>
        </template>
        <p v-else class="flow__meta flow__meta--pending">
          {{ Number(row.isAudit) === AUDIT_STATUS.SUBMIT ? '等待审核中…' : '保存未提交' }}
        </p>
      </div>
    </li>
    <li v-if="!flows?.length" class="flow__empty">暂无审核记录</li>
  </ol>
</template>

<script setup>
import { AUDIT_STATUS, SYSTEM_AUTO_PASS } from '@/services/constants'
import { auditStatusClass, flowLevelLabel, formatDateTime } from '@/services/verify'

defineProps({
  /** 审核行列表（ViewLeaveAuditFlow / ViewVerifyMainDiary 等，按 verifyProcessId 升序） */
  flows: { type: Array, default: () => [] },
  /** 流程配置（ViewRelProcessInternship 行），用于推算级别角色名；日志等自带角色名的审核行可不传 */
  process: { type: Object, default: null }
})

const AUDIT_STATUS_CLASS = { [AUDIT_STATUS.PASS]: 'ok', [AUDIT_STATUS.NOTPASS]: 'bad' }

/** 已出结果（通过 / 不通过 / 退回）的行才显示审核人与意见 */
function isDecided(row) {
  return [AUDIT_STATUS.PASS, AUDIT_STATUS.NOTPASS, AUDIT_STATUS.BACK].includes(Number(row.isAudit))
}

function flowStatusText(row, flows) {
  const status = Number(row.isAudit)
  // 退回后后端新建一条待提交行：历史里有退回记录时，这条显示为「待重新提交」
  if (status === AUDIT_STATUS.SAVE && (flows || []).some((r) => Number(r.isAudit) === AUDIT_STATUS.BACK)) return '待重新提交'
  if (status === AUDIT_STATUS.PASS && String(row.reason || '').includes(SYSTEM_AUTO_PASS)) return '自动通过'
  return { [AUDIT_STATUS.SAVE]: '待提交', [AUDIT_STATUS.SUBMIT]: '待审核', [AUDIT_STATUS.PASS]: '审核通过', [AUDIT_STATUS.NOTPASS]: '审核不通过', [AUDIT_STATUS.BACK]: '审核退回' }[status] || '—'
}
</script>

<style scoped>
.flow { margin: 0; padding: 0; list-style: none; }
.flow__item { position: relative; display: flex; padding: 0 0 16px 22px; }
.flow__item:last-child { padding-bottom: 0; }
/* 竖线连接各级 */
.flow__item::before { position: absolute; top: 14px; bottom: -2px; left: 5px; width: 2px; background: #e3e8ef; content: ""; }
.flow__item:last-child::before { display: none; }
.flow__dot { position: absolute; top: 4px; left: 0; width: 12px; height: 12px; border: 2px solid #cfd7e3; border-radius: 50%; background: #fff; }
.flow__dot--ok { border-color: #12805c; background: #12805c; }
.flow__dot--bad { border-color: var(--danger); background: var(--danger); }
.flow__body { min-width: 0; flex: 1; }
.flow__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.flow__head strong { min-width: 0; font-size: 14px; word-break: break-all; }
.flow__meta { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
.flow__meta--pending { color: #ad5a06; }
.flow__reason { margin: 6px 0 0; padding: 8px 10px; color: #38465a; background: #f6f8fb; border-radius: 6px; font-size: 13px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
.flow__empty { color: #98a3b2; font-size: 13px; text-align: center; }

.status-tag { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.status-tag--ok { background: #eaf7f2; color: #12805c; }
.status-tag--warn { background: #fff4e7; color: #ad5a06; }
.status-tag--bad { background: #fdecec; color: var(--danger); }
</style>
