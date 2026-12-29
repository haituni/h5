// 学生「可发起业务的实习记录」：校外岗位（RelStuInternshipPost）/ 校内题目（RelTitleStudent），
// 仅限实习关系已审核通过、且项目本身审核通过（实习计划制定流程 PASS）的项目。请假、日志等页面共用。
import { getSomeRecordsView, queryEncrypted } from './api'
import { AUDIT_STATUS, PROCESS_TYPE, SEARCH_OPERATOR } from './constants'
import { normalizeList } from './verify'

export { normalizeList }

const num = (v) => {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) ? null : n
}


function pick(row, ...keys) {
  for (const key of keys) {
    if (row?.[key] != null && row[key] !== '') return row[key]
  }
  return null
}

function isApprovedRelation(row) {
  return row?.isAllVerified === true || num(pick(row, 'isAudit', 'is_audit')) === AUDIT_STATUS.PASS
}

/**
 * 项目「实习计划制定」流程最新审核记录为通过的 internshipId 集合（与 PC 端 useApprovedInternshipIds 一致）。
 * 查询失败时返回 null，调用方据此决定是否跳过过滤。
 */
export async function loadApprovedInternshipIds() {
  try {
    const planRows = normalizeList(await queryEncrypted('ViewRelProcessInternship', { processTypeCode: PROCESS_TYPE.INTERNSHIP_PLAN_MAKE }))
    const expected = new Map()
    for (const row of planRows) {
      if (row?.id == null || row?.internshipId == null || row?.internshipId === '') continue
      expected.set(String(row.id), row.internshipId)
    }
    if (!expected.size) return new Set()
    const scopeIds = [...new Set([...expected.values()].map(String))]
    const verifyRows = normalizeList(await queryEncrypted(
      'ViewVerifyProcessInternshipMerge',
      { processId: [...expected.keys()].join(','), internshipId: scopeIds.join(','), isAudit: AUDIT_STATUS.PASS },
      { processId: SEARCH_OPERATOR.IN, internshipId: SEARCH_OPERATOR.IN, isAudit: SEARCH_OPERATOR.EQ }
    ))
    const approved = new Set()
    for (const row of verifyRows) {
      if (num(row?.isAudit) !== AUDIT_STATUS.PASS) continue
      const expectedId = expected.get(String(row?.processId))
      if (expectedId != null && String(row?.internshipId) === String(expectedId)) approved.add(String(expectedId))
    }
    return approved
  } catch {
    // 审批状态查询失败时不做过滤；后续业务查询若同样失败会给出明确报错
    return null
  }
}

/**
 * 当前学生已审核通过的实习记录。
 * @returns {Promise<Array<{ key: string, value: number, mode: 'EXTERNAL'|'INTERNAL', internshipId: number, label: string }>>}
 *   value 即业务表的 stuInternshipId / relationId（校外 = rel_stu_internship_post.id，校内 = rel_title_student.id）
 */
export async function loadApprovedRelations(studentId) {
  if (!studentId) return []
  const [extRes, intRes] = await Promise.allSettled([
    getSomeRecordsView('ViewVerifyProcessRelStuInternshipPostMerge', { studentId: String(studentId), page: 1, size: 500 }),
    getSomeRecordsView('ViewVerifyProcessRelTitleStudentMerge', { stuId: studentId, page: 1, size: 500 })
  ])
  const ext = extRes.status === 'fulfilled' ? normalizeList(extRes.value) : []
  const int = intRes.status === 'fulfilled' ? normalizeList(intRes.value) : []
  const approvedIds = await loadApprovedInternshipIds()
  const extOptions = ext.filter(isApprovedRelation).map((item) => {
    const value = num(pick(item, 'relationId', 'relStuInternshipPostId', 'id'))
    const postName = pick(item, 'internshipPostName', 'selfPostName') || ''
    return {
      key: `ext_${value}`,
      value,
      mode: 'EXTERNAL',
      tableName: 'RelStuInternshipPost',
      internshipId: num(item.internshipId),
      label: `校外 · ${pick(item, 'internshipName') || ''}${postName ? ` · ${postName}` : ''}`
    }
  })
  const intOptions = int.filter(isApprovedRelation).map((item) => {
    const value = num(pick(item, 'relationId', 'relTitleStudentId', 'id'))
    return {
      key: `int_${value}`,
      value,
      mode: 'INTERNAL',
      tableName: 'RelTitleStudent',
      internshipId: num(item.internshipId),
      label: `校内 · ${pick(item, 'internshipName') || ''}${item.name ? ` · ${item.name}` : ''}`
    }
  })
  let list = [...extOptions, ...intOptions].filter((item) => item.value && item.internshipId)
  // 项目被退回修改期间不展示该项目下的记录（与 PC 端一致）；审批状态查不到时不做过滤
  if (approvedIds instanceof Set) list = list.filter((item) => approvedIds.has(String(item.internshipId)))
  return list
}
