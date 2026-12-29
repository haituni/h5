// 与 PC 端 Internship-Front/src/utils/constant.js 及后端 Constant.java 保持一致的业务常量。
// H5 只声明用到的子集。

/** 审核状态（MainVerifyProcess.isAudit） */
export const AUDIT_STATUS = Object.freeze({
  SAVE: -1,
  SUBMIT: 0,
  PASS: 1,
  NOTPASS: 2,
  BACK: 3
})

export const AUDIT_STATUS_NAME = Object.freeze({
  [AUDIT_STATUS.SAVE]: '待提交',
  [AUDIT_STATUS.SUBMIT]: '待审核',
  [AUDIT_STATUS.PASS]: '审核通过',
  [AUDIT_STATUS.NOTPASS]: '审核不通过',
  [AUDIT_STATUS.BACK]: '审核退回'
})

/** 审核级别（流程配置 verifyTypeId）：NO_VERIFY 表示系统自动通过 */
export const VERIFY_LEVEL = Object.freeze({
  NO_VERIFY: 1,
  ONE_VERIFY: 2,
  TWO_VERIFYS: 3
})

/** 实习流程类型（后端 Constant.PROCESS_TYPE） */
export const PROCESS_TYPE = Object.freeze({
  INTERNSHIP_PLAN_MAKE: 'INTERNSHIP_PLAN_MAKE', // 实习计划制定（项目审核是否通过看这条流程）
  EXTERNAL_STUDENT_SELECT_POST: 'EXTERNAL_STUDENT_SELECT_POST', // 校外实习-学生报名岗位
  EXTERNAL_STUDENT_SELF_DECLARATION: 'EXTERNAL_STUDENT_SELF_DECLARATION', // 校外实习-学生自主申报
  INTERNAL_STUDENT_TEACHER_MATCH: 'INTERNAL_STUDENT_TEACHER_MATCH' // 校内实习-师生互选
})

/** 通用查询操作符（/dataList/getSomeRecords 的 reg，与后端 Constant.SEARCH_OPERATOR 一致） */
export const SEARCH_OPERATOR = Object.freeze({
  EQ: '=',
  NE: '!=',
  LIKE: '≈',
  IN: '()',
  FIND_IN: 'fi()', // 字段为「12|14|17」管道分隔的多值时，按集合交集匹配
  LE: '<=',
  GE: '>='
})

/** 流程配置中各级审核角色名称字段（下标 = 审核级别 - 1） */
export const VERIFY_ROLE_NAME_FIELDS = Object.freeze([
  'verifyFirstRoleName',
  'verifySecondRoleName',
  'verifyThirdRoleName',
  'verifyFourthRoleName',
  'verifyFifthRoleName'
])

/** 请假：业务表名与审核行 tableName */
export const LEAVE_TABLE_NAME = 'MainLeave'
/** 请假流程在流程配置中没有固定编码，PC 端与后端均按名称「请假」模糊匹配 */
export const LEAVE_PROCESS_NAME = '请假'
/** 系统自动通过的审核行标记（verifyUserId / reason） */
export const SYSTEM_AUTO_PASS = '系统自动通过'

/** 自主实习虚拟岗位编码（岗位报名列表需排除） */
export const SELF_INTERNSHIP_POST_CODE = 'SELF_INTERNSHIP'

/** 岗位报名上限（跨项目累计，后端同样校验） */
export const MAX_APPLY_POSTS = 3
