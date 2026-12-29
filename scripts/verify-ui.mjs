import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import crypto from 'node:crypto'

const baseUrl = 'http://localhost:5174'
const browserCandidates = process.platform === 'win32'
  ? [
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    ]
  : [
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    ]
const edgePath = process.env.PLAYWRIGHT_BROWSER_PATH || browserCandidates.find(p => existsSync(p))
const screenshotDir = fileURLToPath(new URL('../artifacts/', import.meta.url))
// 「更早」历史记录的时间：mock 与断言共用，避免硬编码日期导致脚本过期
const yesterdayIso = new Date(Date.now() - 86400000).toISOString()

// 与后端 EncryptUtil 一致的一次性密钥：GET /common/getKey 返回 { key(7位), value(索引) }，
// 完整密钥 = key + 两位索引 + reverse(key) = 16 字节 → AES-128-ECB；密文末尾拼两位索引
const CRYPT_KEY = 'm5f0x9q'
const CRYPT_INDEX = 7
const WHOLE_KEY = Buffer.from(CRYPT_KEY + '0' + CRYPT_INDEX + [...CRYPT_KEY].reverse().join(''), 'utf8')
function decryptKeyword(encrypted) {
  const body = encrypted.slice(0, -2)
  const decipher = crypto.createDecipheriv('aes-128-ecb', WHOLE_KEY, null)
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8')
}
const pixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP4z8DAwMDAxMDAwMAAAAwBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64'
)

await mkdir(screenshotDir, { recursive: true })

console.log('Launching Edge for UI verification...')
const browser = await chromium.launch({
  executablePath: edgePath,
  headless: true,
  timeout: 15000,
  args: ['--disable-gpu', '--no-first-run']
})

async function createContext(viewport, options = {}) {
  const context = await browser.newContext({
    viewport,
    locale: 'zh-CN',
    geolocation: { latitude: 31.230416, longitude: 121.473701 },
    permissions: ['geolocation']
  })
  context.setDefaultTimeout(10000)
  let submitted = false
  let uploadCount = 0
  let selfApp = null
  let remindCalls = 0
  let exportCalls = 0
  // 岗位报名 / 选题的内存状态；调用参数解密后记录，用于断言加密链路
  const postApps = []
  const topicSels = []
  let topicSelSeq = 800
  let verifySeq = 900
  const decryptedCalls = []

  // ---- 请假内存状态（MainLeave + 审核行 MainVerifyProcess[tableName=MainLeave]）----
  // 请假流程配置：项目 401 需辅导员（2001）一级审核；项目 402 无需审核（提交即自动通过）
  const leaveNow = Date.now()
  const pad2 = (n) => String(n).padStart(2, '0')
  const dayAt = (offset, hh, mm = 0) => {
    const d = new Date(leaveNow + offset * 86400000)
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(hh)}:${pad2(mm)}:00`
  }
  const LEAVE_PROCESSES = [
    { id: 4101, internshipId: 401, internshipName: '软件工程实训', processTypeName: '请假', processTypeCode: 'LEAVE', verifyTypeId: 2, verifyFirstRoleId: 9, verifyFirstRoleName: '辅导员', startTime: new Date(leaveNow - 7 * 86400000).toISOString(), endTime: new Date(leaveNow + 180 * 86400000).toISOString() },
    { id: 4102, internshipId: 402, internshipName: '校内实训项目', processTypeName: '请假', processTypeCode: 'LEAVE', verifyTypeId: 1, verifyFirstRoleId: 0, verifyFirstRoleName: '', startTime: new Date(leaveNow - 7 * 86400000).toISOString(), endTime: new Date(leaveNow + 180 * 86400000).toISOString() }
  ]
  const PLAN_ROWS = [
    { id: 4001, internshipId: 401, processTypeCode: 'INTERNSHIP_PLAN_MAKE', processTypeName: '实习计划制定' },
    { id: 4002, internshipId: 402, processTypeCode: 'INTERNSHIP_PLAN_MAKE', processTypeName: '实习计划制定' }
  ]
  const PLAN_APPROVALS = [{ processId: 4001, internshipId: 401, isAudit: 1 }, { processId: 4002, internshipId: 402, isAudit: 1 }]
  const leaves = []
  const leaveFlows = []
  const submittedLeaveIds = []
  let leaveSeq = 1000
  let leaveFlowSeq = 5000
  const leaveStudents = { 1001: { name: '张三', account: '20240001' }, 1002: { name: '李四', account: '20240002' }, 1003: { name: '王五', account: '20240003' } }
  function seedLeave({ studentId, stuInternshipId, relationTable, internshipId, start, end, remarks, flow }) {
    const process = LEAVE_PROCESSES.find((p) => p.internshipId === internshipId) || {}
    const leave = { id: ++leaveSeq, studentId, stuInternshipId, relationTable, internshipId, startTime: start, endTime: end, remarks, verifyTypeId: process.verifyTypeId ?? 1, currentVerifyTypeId: 1, isDeleted: false }
    leaves.push(leave)
    if (flow) {
      leaveFlows.push({
        verifyProcessId: ++leaveFlowSeq, relationId: leave.id, leaveId: leave.id, processId: process.id ?? null,
        createUserId: studentId, verifyUserId: flow.verifyUserId, isAudit: flow.isAudit, reason: flow.reason || '',
        verifyTypeName: flow.verifyTypeName ?? '', verifyTypeId: process.verifyTypeId ?? 1,
        verifyUserName: flow.verifyUserName || null, createTime: dayAt(-1, 9), updateTime: dayAt(-1, 9)
      })
    }
    return leave
  }
  seedLeave({ studentId: 1001, stuInternshipId: 301, relationTable: 'RelStuInternshipPost', internshipId: 401, start: dayAt(1, 9), end: dayAt(1, 18), remarks: '身体不适，需就医' }) // 待提交草稿
  seedLeave({ studentId: 1001, stuInternshipId: 301, relationTable: 'RelStuInternshipPost', internshipId: 401, start: dayAt(2, 9), end: dayAt(4, 18), remarks: '家中有急事', flow: { verifyUserId: '2001', isAudit: 0, verifyTypeName: '辅导员审核' } }) // 待审核
  seedLeave({ studentId: 1002, stuInternshipId: 302, relationTable: 'RelStuInternshipPost', internshipId: 401, start: dayAt(-5, 9), end: dayAt(-4, 18), remarks: '参加企业面试', flow: { verifyUserId: '2001', isAudit: 1, reason: '同意', verifyUserName: '刘老师', verifyTypeName: '辅导员审核' } }) // 已通过（可退回）
  seedLeave({ studentId: 1003, stuInternshipId: 303, relationTable: 'RelStuInternshipPost', internshipId: 401, start: dayAt(-9, 9), end: dayAt(-8, 18), remarks: '回家看看', flow: { verifyUserId: '2001', isAudit: 2, reason: '事由不充分', verifyUserName: '刘老师', verifyTypeName: '辅导员审核' } }) // 不通过
  seedLeave({ studentId: 1002, stuInternshipId: 302, relationTable: 'RelStuInternshipPost', internshipId: 401, start: dayAt(3, 9), end: dayAt(3, 18), remarks: '指导老师待审', flow: { verifyUserId: '2002', isAudit: 0, verifyTypeName: '指导老师审核' } }) // 指导老师 2002 可见
  /** 模拟后端 getPredicate：默认等值，reg 支持 ≈ / () / fi() / <= / >= */
  function applyQuery(rows, searchKey = {}, reg = {}) {
    return rows.filter((row) => Object.entries(searchKey).every(([key, value]) => {
      if (value == null || value === '') return true
      const op = reg[key] || '='
      const actual = row[key]
      if (op === '()') return String(value).split(',').map((v) => v.trim()).includes(String(actual))
      if (op === 'fi()') return String(actual ?? '').split('|').filter(Boolean).includes(String(value))
      if (op === '≈') return String(actual ?? '').includes(String(value))
      const a = new Date(actual).getTime()
      const b = new Date(String(value).replace(' ', 'T')).getTime()
      if (op === '<=') return a <= b
      if (op === '>=') return a >= b
      return String(actual) === String(value)
    }))
  }
  const leaveViewRows = (view) => {
    if (view === 'ViewLeaveAuditFlow') return leaveFlows
    if (view === 'ViewLeaveUniversalDetails') {
      return leaves.filter((l) => !l.isDeleted).map((l) => ({
        leaveId: l.id, stuInternshipId: l.stuInternshipId, startTime: l.startTime, endTime: l.endTime, remarks: l.remarks,
        studentId: l.studentId, studentName: leaveStudents[l.studentId]?.name, studentAccount: leaveStudents[l.studentId]?.account,
        internshipMode: l.relationTable === 'RelTitleStudent' ? 'INTERNAL' : 'EXTERNAL',
        teacherId: 2001, teacherName: '刘老师', relationTable: l.relationTable
      }))
    }
    if (view === 'ViewRelProcessInternship') return PLAN_ROWS.concat(LEAVE_PROCESSES)
    if (view === 'ViewVerifyProcessInternshipMerge') return PLAN_APPROVALS
    return []
  }
  const queryLeaveView = (body) => {
    const view = decryptKeyword(body.keyWords)
    const searchKey = JSON.parse(decryptKeyword(body.searchKey) || '{}')
    const reg = JSON.parse(decryptKeyword(body.reg) || '{}')
    decryptedCalls.push({ api: 'getSomeRecords', view, searchKey, reg })
    const rows = applyQuery(leaveViewRows(view), searchKey, reg)
    const sort = body.sort || {}
    if (sort.properties) {
      rows.sort((a, b) => {
        const x = a[sort.properties]
        const y = b[sort.properties]
        const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''))
        return sort.direction === 'ASC' ? cmp : -cmp
      })
    }
    return rows
  }
  /** 与后端 ensureSubmitVerifyProcess 一致：已有待审核/已通过记录时幂等跳过；免审核流程直接系统自动通过 */
  function submitLeaveAudit(leaveId) {
    const leave = leaves.find((l) => l.id === Number(leaveId) && !l.isDeleted)
    if (!leave) return { status: 500, message: '请假记录不存在' }
    submittedLeaveIds.push(leave.id)
    const existing = leaveFlows.filter((f) => f.leaveId === leave.id)
    if (existing.some((f) => f.isAudit === 0 || f.isAudit === 1)) return null
    const process = LEAVE_PROCESSES.find((p) => p.internshipId === leave.internshipId) || null
    const noVerify = (process?.verifyTypeId ?? leave.verifyTypeId ?? 1) < 2
    leaveFlows.push({
      verifyProcessId: ++leaveFlowSeq, relationId: leave.id, leaveId: leave.id, processId: process?.id ?? null,
      createUserId: leave.studentId, verifyUserId: noVerify ? '系统自动通过' : '2001',
      isAudit: noVerify ? 1 : 0, reason: noVerify ? '系统自动通过' : '',
      verifyTypeName: process?.verifyFirstRoleName ? `${process.verifyFirstRoleName}审核` : '', verifyTypeId: process?.verifyTypeId ?? 1,
      verifyUserName: noVerify ? '系统' : null, createTime: dayAt(0, 9), updateTime: dayAt(0, 9)
    })
    return null
  }

  // ---- 实习日志内存状态（MainDiary + 期次 + 审核行 [tableName=MainDiary]），校内导师为陈老师（2002）----
  const DIARY_PERIODS = [
    { id: 2103, internshipId: 401, periodIndex: 3, beginTime: dayAt(-7, 0), endTime: dayAt(-1, 23, 59) },
    { id: 2104, internshipId: 401, periodIndex: 4, beginTime: dayAt(0, 0), endTime: dayAt(6, 23, 59) },
    { id: 2105, internshipId: 401, periodIndex: 5, beginTime: dayAt(7, 0), endTime: dayAt(13, 23, 59) },
    { id: 2202, internshipId: 402, periodIndex: 2, beginTime: dayAt(0, 0), endTime: dayAt(13, 23, 59) }
  ]
  const diaryStudents = { 301: { studentId: 1001, studentName: '张三', studentAccount: '20240001' }, 302: { studentId: 1002, studentName: '李四', studentAccount: '20240002' }, 303: { studentId: 1003, studentName: '王五', studentAccount: '20240003' } }
  const diaries = []
  const diaryFlows = []
  const ossFiles = []
  const diarySubmits = []

  // ---- 通知内存状态（MainNotice + 收件人）：张三（1001）收件，刘老师（2001，辅导员）/ 陈老师（2002）可发 ----
  const noticeUserId = options.teacher === 'school' ? 2002 : options.teacher === 'unbound' ? 2003 : options.teacher ? 2001 : 1001
  const NOTICE_PUBLISHERS = { 2001: '刘老师', 2002: '陈老师' }
  const NOTICE_INTERNSHIPS = { 2001: [401], 2002: [401, 402], 2003: [] }
  const NOTICE_BOUND = { 401: [1001, 1002, 1003], 402: [1001] }
  const notices = []
  const noticeReceivers = []
  const noticeCalls = []
  let noticeSeq = 8000
  let receiverSeq = 9000
  function seedNotice({ internshipId, publisherId, title, content, time, readers }) {
    const notice = { id: ++noticeSeq, title, content, internshipId, publisherId, publishTime: time, isDeleted: false }
    notices.push(notice)
    for (const reader of readers) {
      const isRead = reader < 0 // 负数表示该学生已读
      noticeReceivers.push({ id: ++receiverSeq, noticeId: notice.id, studentId: Math.abs(reader), isRead, readTime: isRead ? dayAt(-1, 9) : null })
    }
    return notice
  }
  const noticeRow = (n) => ({ ...n, publisherName: NOTICE_PUBLISHERS[n.publisherId], internshipName: LEAVE_PROCESSES.find((p) => p.internshipId === n.internshipId)?.internshipName || `项目 ${n.internshipId}` })
  const noticeStats = (n) => {
    const rs = noticeReceivers.filter((r) => r.noticeId === n.id)
    return { receiverCount: rs.length, readCount: rs.filter((r) => r.isRead).length }
  }
  // 张三：陈老师的「第四期日志提醒」已读（带附件），刘老师的「实习安全提醒」未读
  const seededNotice = seedNotice({ internshipId: 401, publisherId: 2002, title: '请在本周五前提交第四期实习日志', content: '各位同学：第四期实习日志的截止时间是本周五 18:00，请按时提交。', time: dayAt(-1, 16), readers: [-1001, 1002, 1003] })
  seedNotice({ internshipId: 401, publisherId: 2001, title: '实习安全提醒', content: '近期气温骤降，上下班途中注意交通安全。', time: dayAt(-2, 10), readers: [1001, 1002, 1003] })
  ossFiles.push({ id: 7101, fileName: '日志提交要求.pdf', fileSize: '102400', relationIds: seededNotice.id, tableName: 'MainNotice' })
  let diarySeq = 3000
  let diaryFlowSeq = 6000
  const diaryOf = (relationId, periodId) => diaries.find((d) => String(d.relationId) === String(relationId) && String(d.periodId) === String(periodId))
  function diaryJson(diary) {
    if (!diary) return null
    const flows = diaryFlows.filter((flow) => flow.leaveId === diary.id).sort((a, b) => a.verifyProcessId - b.verifyProcessId)
    const latest = flows[flows.length - 1] || null
    return { ...diary, diaryId: diary.id, relationId: diary.id, verifyProcessId: latest?.verifyProcessId ?? null, diaryRelationId: diary.relationId, diaryTableName: diary.tableName, isAudit: latest?.isAudit ?? null, isAllVerified: latest?.isAudit === 1, reason: latest?.reason ?? '' }
  }
  function seedDiary(relationId, periodId, title, flow) {
    const diary = { id: ++diarySeq, relationId, tableName: 'RelStuInternshipPost', periodId, title, content: `${title}：本周工作内容与收获。`, submit: flow.isAudit !== -1, verifyTypeId: 2, currentVerifyTypeId: 2, totalScore: flow.isAudit === 1 ? 85 : null, remarks: flow.isAudit === 1 ? '进步明显。' : flow.isAudit === 3 ? '请补充具体工作内容。' : null, createTime: dayAt(-2, 20) }
    diaries.push(diary)
    diaryFlows.push({ id: ++diaryFlowSeq, verifyProcessId: diaryFlowSeq, relationId: diary.id, leaveId: diary.id, createUserId: diaryStudents[relationId].studentId, verifyUserId: '2002', isAudit: flow.isAudit, reason: flow.reason ?? '', verifyUserName: flow.isAudit === 0 ? null : '陈老师', currentRoleName: '校内导师', verifyFirstRoleName: '校内导师', createTime: dayAt(-2, 20), updateTime: dayAt(-1, 9) })
    return diary
  }
  seedDiary(301, 2103, '第三周：完成商品上架流程梳理', { isAudit: 0 }) // 张三 待批阅
  seedDiary(301, 2104, '第四周：客户服务与复盘', { isAudit: 0 }) // 张三 待批阅
  seedDiary(302, 2104, '第四周：数据标注质量提升', { isAudit: 1, reason: '进步明显。' }) // 李四 已通过
  seedDiary(303, 2104, '第四周：独立负责店铺运营', { isAudit: 3, reason: '请补充具体工作内容。' }) // 王五 已退回
  /** 极简 multipart 解析：取表单字段与文件名，供附件上传断言 */
  function parseMultipart(buffer, contentType) {
    const fields = {}
    const files = []
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '')
    if (!buffer || !boundary) return { fields, files }
    const delimiter = Buffer.from(`--${boundary[1] || boundary[2]}`)
    let start = buffer.indexOf(delimiter)
    while (start >= 0) {
      const next = buffer.indexOf(delimiter, start + delimiter.length)
      if (next < 0) break
      const part = buffer.subarray(start + delimiter.length, next)
      const headerEnd = part.indexOf('\r\n\r\n')
      if (headerEnd >= 0) {
        const header = part.subarray(0, headerEnd).toString('utf-8')
        const name = /name="([^"]+)"/.exec(header)?.[1]
        const filename = /filename="([^"]*)"/.exec(header)?.[1]
        const value = part.subarray(headerEnd + 4, part.length - 2)
        if (filename != null) files.push({ fileName: filename, size: value.length })
        else if (name) fields[name] = value.toString('utf-8')
      }
      start = next
    }
    return { fields, files }
  }

  await context.route('**/api/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const apiPath = url.pathname.replace(/^\/api/, '')
    const corsHeaders = {
      'access-control-allow-origin': baseUrl,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'Content-Type, X-Token',
      'access-control-allow-methods': 'GET, POST, PUT, OPTIONS'
    }

    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders })
      return
    }

    if (apiPath === '/main-sign/static-map') {
      await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'image/png', body: pixelPng })
      return
    }

    if (apiPath === '/main-sign/geo-address') {
      await route.fulfill({ status: 200, headers: corsHeaders, json: { status: 200, message: 'success', data: { address: '上海市黄浦区南京东路街道人民广场' } } })
      return
    }

    let data = null
    if (apiPath === '/common/getKey') data = { key: CRYPT_KEY, value: CRYPT_INDEX }
    else if (apiPath === '/sign/login') data = 'login success'
    else if (apiPath === '/sign/info') {
      // 对齐后端 getLoginUser()：userInfo 不含 jobCode，只有 jobId / jobName（身份类别）；roles 为角色 ID 数字数组。
      // 辅导员 / 校内老师来自人员导入表的「身份类别」列，学生为「同学」。
      const users = {
        counselor: { id: 2001, account: 'Laoshi1', name: '刘老师', jobId: 3, jobName: '辅导员', departmentName: '电子信息学院', roles: [9] },
        school: { id: 2002, account: 'Laoshi2', name: '陈老师', jobId: 2, jobName: '校内老师', departmentName: '电子信息学院', roles: [7] },
        // 身份类别是辅导员但没绑班级：应提示去配置，而非停在「识别中」
        unbound: { id: 2003, account: 'Laoshi3', name: '赵老师', jobId: 3, jobName: '辅导员', departmentName: '电子信息学院', roles: [9] },
        student: { id: 1001, account: '20240001', name: '张三', jobId: 1, jobName: '同学', departmentName: '计算机网络技术2456班', roles: [8] }
      }
      const u = users[options.teacher === 'school' ? 'school' : options.teacher === 'unbound' ? 'unbound' : options.teacher ? 'counselor' : 'student']
      const { roles, ...userInfo } = u
      data = { userInfo, roles, menuList: [] }
    } else if (options.teacher === 'school' && apiPath.includes('ViewRelCounselorClass')) {
      data = [] // 校内老师无辖班级绑定
    } else if (options.teacher === 'unbound' && apiPath.includes('ViewRelCounselorClass')) {
      data = [] // 辅导员身份但未绑定班级
    } else if (options.teacher === 'school' && apiPath.includes('ViewVerifyProcessRelIntTeacherStudentMerge')) {
      data = [{ internshipId: 401, internshipName: '软件工程实训', teacherId: 2002, isAllVerified: true }]
    } else if (options.teacher && apiPath.includes('ViewRelCounselorClass')) {
      data = [{ id: 5, classId: 11, className: '软件工程1班', counselorId: 2001 }]
    } else if (options.teacher && apiPath.includes('attendance-stats')) {
      const body = request.postDataJSON()?.node || {}
      const sk = body.searchKey || {}
      const today = new Date()
      const pad = (n) => String(n).padStart(2, '0')
      const statDate = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
      const base = { classId: 11, className: '软件工程1班', internshipId: 401, internshipName: '岗位实习A', statDate, schoolTeacherName: '刘老师', internshipPostId: 501 }
      const allRows = [
        { ...base, stuInternshipId: 301, studentId: 1001, studentName: '张三', studentAccount: '20240001', internshipPostName: '跨境电商运营', companyName: '某跨境电商有限公司', signInTime: `${statDate} 08:01:00`, signOutTime: null, signedIn: 1, signedOut: 0, signStatus: 'FULL', signCount: 1, signOutRequired: false },
        { ...base, stuInternshipId: 302, studentId: 1002, studentName: '李四', studentAccount: '20240002', internshipPostName: '数据标注', companyName: null, signInTime: `${statDate} 08:05:00`, signOutTime: `${statDate} 17:30:00`, signedIn: 1, signedOut: 1, signStatus: 'FULL', signCount: 2, signOutRequired: true },
        { ...base, stuInternshipId: 303, studentId: 1003, studentName: '王五', studentAccount: '20240003', internshipPostName: '跨境电商运营', companyName: '某跨境电商有限公司', signInTime: null, signOutTime: null, signedIn: 0, signedOut: 0, signStatus: 'NONE', signCount: 0, signOutRequired: true }
      ]
      let rows = allRows
      const statuses = String(sk.signStatus || '').split(',').filter(Boolean).map((s) => s.toUpperCase())
      if (statuses.length) rows = rows.filter((r) => statuses.includes(r.signStatus.toUpperCase()))
      if (sk.studentAccount) rows = rows.filter((r) => r.studentAccount.includes(String(sk.studentAccount).trim()))
      if (sk.studentName) rows = rows.filter((r) => r.studentName.includes(String(sk.studentName).trim()))
      const summary = {
        total: rows.length,
        full: rows.filter((r) => r.signStatus === 'FULL').length,
        partial: rows.filter((r) => r.signStatus === 'PARTIAL').length,
        none: rows.filter((r) => r.signStatus === 'NONE').length
      }
      const pageNo = Math.max(1, Number(body.pageInfo?.page) || 1)
      const pageSize = Math.max(1, Number(body.pageInfo?.size) || 20)
      data = {
        content: rows.slice((pageNo - 1) * pageSize, pageNo * pageSize),
        totalElements: rows.length,
        page: { totalElements: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / pageSize)), number: pageNo - 1, size: pageSize },
        summary
      }
    } else if (options.teacher && apiPath.includes('attendance-details')) {
      const sk = request.postDataJSON()?.node?.searchKey || {}
      const today = new Date()
      const pad = (n) => String(n).padStart(2, '0')
      const statDate = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
      const byStu = {
        301: [{ id: 1, signType: 1, address: '上海市黄浦区南京东路街道延安高架路凯迪拉克·上海音乐厅', imgId: 701, createTime: `${statDate} 08:01:00` }],
        302: [
          { id: 2, signType: 1, address: '校内实训楼 302', imgId: null, createTime: `${statDate} 08:05:00` },
          { id: 3, signType: 2, address: '校内实训楼 302', imgId: null, createTime: `${statDate} 17:30:00` }
        ]
      }
      const detailRows = byStu[Number(sk.stuInternshipId)] || []
      data = { content: detailRows, totalElements: detailRows.length, page: { totalElements: detailRows.length, totalPages: 1, number: 0, size: 100 } }
    } else if (options.teacher && apiPath.includes('remind-targets')) {
      data = {
        content: [
          { studentName: '王五', studentAccount: '20240003', className: '软件工程1班', signStatus: 'NONE', signInTime: null, signOutTime: null, phone: null }
        ],
        total: 1,
        missingPhone: 1
      }
    } else if (options.teacher && apiPath.includes('remind-incomplete')) {
      remindCalls += 1
      const sk = request.postDataJSON()?.node?.searchKey || {}
      assert.ok(sk.viewRole === 'COUNSELOR' || sk.viewRole === 'SCHOOL_TEACHER', '提醒应带 viewRole')
      data = { receiverCount: 1, skippedNoAccount: 2, batchCount: 1, dryRun: true, sent: false }
    } else if (apiPath === '/main-sign/export-managed-internships') {
      exportCalls += 1
      const role = request.postDataJSON()?.viewRole
      assert.ok(role === 'COUNSELOR' || role === 'SCHOOL_TEACHER', `导出应带 viewRole，实际 ${role}`)
      // 后端返回 xlsx 文件流而非 JSON 信封
      await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: Buffer.from('PK\u0003\u0004mock-xlsx') })
      return
    } else if (apiPath.includes('ViewVerifyProcessRelStuInternshipPostMerge')) {
      const rows = [{
        relationId: 301, internshipId: 401, internshipName: '软件工程实训', internshipPostName: '前端开发',
        intTypeName: options.intTypeName, internshipPostCode: 'EXT_POST', isAudit: null,
        // 请假页按 isAllVerified / isAudit=PASS 判断该实习记录已审核通过
        isAllVerified: options.leave === true
      }]
      if (options.leave) {
        // 第二条可请假实习：校内项目 402（请假无需审核），仅请假用例使用，避免影响打卡页「唯一岗位」逻辑
        rows.push({ relationId: 801, internshipId: 402, internshipName: '校内实训项目', internshipPostName: '小程序方向', internshipPostCode: 'INT_REL', intTypeName: '校内实习', isAudit: null, isAllVerified: true })
      }
      if (selfApp) {
        rows.push({
          relationId: 601, internshipId: 401, internshipName: '软件工程实训', internshipPostCode: 'SELF_INTERNSHIP',
          internshipPostName: '自主实习', intTypeName: '校外实习', isAudit: selfApp.isAudit, isAllVerified: false,
          reason: null, selfCompanyName: selfApp.selfCompanyName, selfPostName: selfApp.selfPostName,
          selfAddress: selfApp.selfAddress, selfRemarks: selfApp.selfRemarks || ''
        })
      }
      data = rows
    } else if (apiPath === '/common/getSomeRecords/RelIntershipUser') {
      data = [{ internshipId: 401 }]
    } else if (apiPath === '/common/getSomeRecords/ViewVerifyProcessRelIntershipUserMerge') {
      data = [{ internshipId: 401, isAudit: 1, isAllVerified: true }]
    } else if (apiPath === '/common/getSomeRecords/ViewMainInternship') {
      data = [{ id: 401, name: '软件工程实训', intTypeName: '校外实习' }]
    } else if (apiPath === '/common/getSomeRecords/SysOssFile') {
      const body = request.postDataJSON() || {}
      data = ossFiles.filter((file) => String(file.relationIds) === String(body.relationIds) && (!body.tableName || file.tableName === body.tableName))
    } else if (apiPath === '/common/getSomeRecords/ViewVerifyMainDiary') {
      const body = request.postDataJSON() || {}
      data = diaryFlows.filter((flow) => String(flow.leaveId) === String(body.relationId)).sort((a, b) => a.verifyProcessId - b.verifyProcessId)
    } else if (apiPath === '/internshipProcess/applySelfInternship') {
      const node = request.postDataJSON()?.node || {}
      assert.ok(node.internshipId === 401, '申请应带实习项目 id')
      assert.ok(node.selfCompanyName && node.selfPostName && node.selfAddress, '申请应包含单位/岗位/地址')
      selfApp = { ...node, relationId: 601, isAudit: 0, reason: null, isAllVerified: false }
      data = { relStuInternshipPostId: 601, isAudit: 0, verifyTypeId: 1, created: true }
    } else if (apiPath === '/internshipProcess/selfInternshipContacts') {
      data = { teacher: '李老师', counselor: '陈辅导员' }
    } else if (apiPath === '/internshipProcess/updateApprovedSelfInternship') {
      data = { relationId: request.postDataJSON()?.node?.relationId ?? null }
    } else if (apiPath.includes('ViewRelProcessInternship')) {
      // 与后端一致：可按 processTypeCode 过滤，不带时返回项目全部流程
      const body = request.postDataJSON() || {}
      const start = new Date(Date.now() - 86400000).toISOString()
      const end = new Date(Date.now() + 7 * 86400000).toISOString()
      const all = [
        { internshipId: 401, processTypeCode: 'EXTERNAL_STUDENT_SELF_DECLARATION', startTime: start, endTime: end, verifyTypeId: 1, verifyFirstRoleId: 11, verifyFirstRoleName: '指导教师' },
        { internshipId: 401, processTypeCode: 'EXTERNAL_STUDENT_SELECT_POST', startTime: start, endTime: end, verifyTypeId: 1, verifyFirstRoleId: 11, verifyFirstRoleName: '指导教师' },
        { internshipId: 401, processTypeCode: 'INTERNAL_STUDENT_TEACHER_MATCH', startTime: start, endTime: end, verifyTypeId: 3, verifyFirstRoleId: 11, verifyFirstRoleName: '指导教师' },
        { internshipId: 401, processTypeCode: 'STUDENT_SIGN', startTime: start, endTime: new Date(Date.now() + 86400000).toISOString(), verifyFirstRoleId: 11, verifyFirstRoleName: '指导教师' }
      ]
      data = all
        .filter((row) => !body.processTypeCode || row.processTypeCode === body.processTypeCode)
        .filter((row) => !body.internshipId || Number(body.internshipId) === row.internshipId)
        // 请假流程配置（带 id / 名称 / 审核级别），供请假页取审核配置；申请页按已知类型分拣时会忽略它
        .concat(LEAVE_PROCESSES
          .filter((row) => !body.processTypeCode || row.processTypeCode === body.processTypeCode)
          .filter((row) => !body.internshipId || Number(body.internshipId) === row.internshipId))
    } else if (apiPath === '/common/getSomeRecords/ViewLeaveUniversalDetails') {
      const body = request.postDataJSON() || {}
      // /common 只支持等值条件：按学生查本人请假单，leaveId 倒序
      data = leaveViewRows('ViewLeaveUniversalDetails')
        .filter((row) => !body.studentId || String(row.studentId) === String(body.studentId))
        .sort((a, b) => b.leaveId - a.leaveId)
    } else if (apiPath === '/dataList/getSomeRecords') {
      // 带操作符的加密查询（请假页用 IN / FIND_IN）
      data = queryLeaveView(request.postDataJSON() || {})
    } else if (apiPath === '/common/saveOneRecord' && url.searchParams.get('tblName') === 'MainLeave') {
      const body = request.postDataJSON() || {}
      if (body.id != null) {
        const leave = leaves.find((l) => l.id === Number(body.id))
        assert.ok(leave, '编辑的请假单应存在')
        for (const key of ['stuInternshipId', 'startTime', 'endTime', 'remarks', 'verifyTypeId', 'currentVerifyTypeId']) {
          if (body[key] != null) leave[key] = body[key]
        }
        data = { ...leave }
      } else {
        const relation = body.stuInternshipId === 801 ? { internshipId: 402, relationTable: 'RelTitleStudent' } : { internshipId: 401, relationTable: 'RelStuInternshipPost' }
        data = {
          id: ++leaveSeq, studentId: 1001, stuInternshipId: Number(body.stuInternshipId), relationTable: relation.relationTable,
          internshipId: relation.internshipId, startTime: body.startTime, endTime: body.endTime, remarks: body.remarks,
          verifyTypeId: body.verifyTypeId, currentVerifyTypeId: 1, isDeleted: false
        }
        leaves.push(data)
      }
    } else if (apiPath === '/diary/periods') {
      const body = request.postDataJSON()?.node || {}
      assert.ok(body.relationId && body.tableName, '期次查询应带 relationId + tableName')
      const internshipId = body.relationId === 801 ? 402 : 401
      // 与后端 getDiaryPeriods 返回一致：periodId / periodIndex / beginTime / endTime / diary
      data = DIARY_PERIODS.filter((period) => period.internshipId === internshipId).map((period) => ({ periodId: period.id, periodIndex: period.periodIndex, beginTime: period.beginTime, endTime: period.endTime, diary: diaryJson(diaryOf(body.relationId, period.id)) }))
    } else if (apiPath === '/diary/submit') {
      const body = request.postDataJSON()?.node || {}
      diarySubmits.push(body)
      let diary = diaryOf(body.relationId, body.periodId)
      if (!diary) {
        diary = { id: ++diarySeq, relationId: body.relationId, tableName: body.tableName, periodId: body.periodId, createTime: dayAt(0, 9) }
        diaries.push(diary)
      }
      Object.assign(diary, { title: body.title, content: body.content, submit: body.submit === true })
      // 与后端 upsertDiaryVerifyProcess 一致：草稿维护待提交占位行；提交复用占位行
      let flow = diaryFlows.find((item) => item.leaveId === diary.id)
      if (!flow) {
        flow = { id: ++diaryFlowSeq, verifyProcessId: diaryFlowSeq, relationId: diary.id, leaveId: diary.id, createUserId: 1001, verifyUserId: '2002', verifyUserName: null, currentRoleName: '校内导师', verifyFirstRoleName: '校内导师', createTime: dayAt(0, 9) }
        diaryFlows.push(flow)
      }
      flow.isAudit = body.submit === true ? 0 : -1
      flow.reason = ''
      data = diary.id
    } else if (apiPath === '/diary/internship-periods') {
      const internshipId = request.postDataJSON()?.node?.internshipId
      data = DIARY_PERIODS.filter((period) => period.internshipId === internshipId)
    } else if (apiPath === '/diary/review/options') {
      // 仅校内导师（2002）名下的待批阅日志
      const pending = options.teacher === 'school' ? diaryFlows.filter((flow) => flow.isAudit === 0) : []
      const map = new Map()
      for (const flow of pending) {
        const diary = diaries.find((item) => item.id === flow.leaveId)
        const period = DIARY_PERIODS.find((item) => item.id === diary.periodId)
        if (!period) continue
        if (!map.has(period.internshipId)) map.set(period.internshipId, { internshipId: period.internshipId, internshipName: '软件工程实训', periods: [] })
        const item = map.get(period.internshipId)
        if (!item.periods.some((p) => p.periodId === period.id)) item.periods.push({ periodId: period.id, periodIndex: period.periodIndex, beginTime: period.beginTime, endTime: period.endTime })
      }
      data = { internships: [...map.values()] }
    } else if (apiPath === '/diary/review/students' || apiPath === '/diary/period-students') {
      const body = request.postDataJSON()?.node || {}
      assert.ok(body.internshipId && body.periodId, '批阅列表应带 internshipId + periodId')
      const rows = Object.entries(diaryStudents).map(([relationId, student]) => ({ ...student, internshipId: body.internshipId, periodId: body.periodId, internshipPostName: '前端开发', diary: diaryJson(diaryOf(relationId, body.periodId)) }))
      if (apiPath === '/diary/period-students') {
        data = rows
      } else {
        const pending = rows.filter((row) => row.diary?.submit === true && row.diary.isAudit === 0)
        const submitted = rows.filter((row) => row.diary?.submit === true).length
        data = { total: pending.length, submittedCount: submitted, notSubmittedCount: rows.length - submitted, pendingReviewCount: pending.length, students: pending }
      }
    } else if (apiPath === '/diary/ai-review') {
      data = { diaryId: request.postDataJSON()?.node?.diaryId, aiReviewStatus: 'SUCCESS', aiReviewScore: 88, aiReviewComment: '日志结构完整，建议补充量化指标。' }
    // ---- 通知：学生收件箱 / 老师发通知（与后端 NoticeController 一致）----
    } else if (apiPath.startsWith('/notice/')) {
      const body = request.postDataJSON()?.node || {}
      const live = notices.filter((n) => !n.isDeleted)
      const byNewest = (a, b) => b.publishTime.localeCompare(a.publishTime) || b.id - a.id
      const paged = (rows) => {
        const pageNo = Number(body.page) || 1
        const size = Number(body.size) || 20
        return { content: rows.slice((pageNo - 1) * size, pageNo * size), totalElements: rows.length, page: pageNo }
      }
      if (apiPath === '/notice/unread-count') {
        data = { count: noticeReceivers.filter((r) => r.studentId === noticeUserId && !r.isRead && live.some((n) => n.id === r.noticeId)).length }
      } else if (apiPath === '/notice/my-inbox') {
        data = paged(noticeReceivers
          .filter((r) => r.studentId === noticeUserId && live.some((n) => n.id === r.noticeId))
          .filter((r) => body.isRead == null || r.isRead === Boolean(body.isRead))
          .map((r) => ({ ...noticeRow(live.find((n) => n.id === r.noticeId)), noticeId: r.noticeId, studentId: r.studentId, isRead: r.isRead, readTime: r.readTime }))
          .sort(byNewest))
      } else if (apiPath === '/notice/mark-read') {
        const ids = body.noticeId != null ? [Number(body.noticeId)] : (body.noticeIds || []).map(Number)
        assert.ok(ids.length > 0, '标记已读应带 noticeId 或 noticeIds')
        noticeCalls.push({ api: 'markRead', ids })
        for (const r of noticeReceivers) {
          if (r.studentId === noticeUserId && ids.includes(r.noticeId) && !r.isRead) {
            r.isRead = true
            r.readTime = dayAt(0, 9)
          }
        }
        data = null
      } else if (apiPath === '/notice/detail') {
        const notice = live.find((n) => n.id === Number(body.noticeId))
        assert.ok(notice, '通知详情应存在')
        data = { ...noticeRow(notice), ...noticeStats(notice) }
      } else if (apiPath === '/notice/my-internships') {
        assert.ok(options.teacher, '只有老师可查询可发通知的项目')
        data = (NOTICE_INTERNSHIPS[noticeUserId] || []).map((internshipId) => ({ internshipId, internshipName: LEAVE_PROCESSES.find((p) => p.internshipId === internshipId)?.internshipName }))
      } else if (apiPath === '/notice/bound-students') {
        data = (NOTICE_BOUND[Number(body.internshipId)] || []).map((studentId) => ({ studentId, studentName: leaveStudents[studentId]?.name, studentAccount: leaveStudents[studentId]?.account }))
      } else if (apiPath === '/notice/my-published') {
        data = paged(live
          .filter((n) => n.publisherId === noticeUserId && (!body.internshipId || Number(body.internshipId) === n.internshipId))
          .sort(byNewest)
          .map((n) => ({ ...noticeRow(n), ...noticeStats(n) })))
      } else if (apiPath === '/notice/publish') {
        assert.ok(options.teacher, '只有老师可发通知')
        assert.ok(body.title && body.content, '发布通知应带标题与正文')
        noticeCalls.push({ api: 'publish', body })
        // studentIds 为空 = 发给该项目下全部绑定学生
        const targets = body.studentIds?.length ? body.studentIds.map(Number) : (NOTICE_BOUND[Number(body.internshipId)] || [])
        const notice = seedNotice({ internshipId: Number(body.internshipId), publisherId: noticeUserId, title: body.title, content: body.content, time: dayAt(0, 10), readers: targets })
        data = { noticeId: notice.id, receiverCount: targets.length }
      } else if (apiPath === '/notice/delete') {
        const notice = live.find((n) => n.id === Number(body.noticeId) && n.publisherId === noticeUserId)
        assert.ok(notice, '只能删除自己发布的通知')
        notice.isDeleted = true
        data = null
      } else {
        await route.fulfill({ status: 404, headers: corsHeaders, json: { status: 404, message: `未模拟接口 ${apiPath}` } })
        return
      }
    } else if (apiPath === '/main-leave/submit-audit') {
      const body = request.postDataJSON() || {}
      assert.ok(body?.node?.leaveId, '提交请假审核应带 node.leaveId')
      const error = submitLeaveAudit(body.node.leaveId)
      if (error) {
        await route.fulfill({ status: 200, headers: corsHeaders, json: error })
        return
      }
      data = null
    } else if (apiPath === '/common/deleteRecordByDelflag' && url.searchParams.get('tblName') === 'MainLeave') {
      const leave = leaves.find((l) => l.id === Number(url.searchParams.get('id')))
      assert.ok(leave, '删除的请假单应存在')
      leave.isDeleted = true
      data = null
    } else if (apiPath.includes('ViewVerifyMainSignMerge')) {
      // 历史记录（昨日签退）+ 当天提交的记录
      const yesterday = {
        id: 502, relationId: 502, stuInternshipId: 301, signType: 2, isAudit: 1,
        createTime: yesterdayIso
      }
      const todayRec = submitted
        ? [{ id: 501, relationId: 501, stuInternshipId: 301, signType: 1, isAudit: 0, createTime: new Date().toISOString() }]
        : []
      data = [yesterday, ...todayRec]
    } else if (apiPath === '/common/minio/upload') {
      uploadCount += 1
      const { fields, files } = parseMultipart(request.postDataBuffer(), request.headers()['content-type'] || '')
      if (fields.tableName === 'main_diary') {
        for (const file of files) ossFiles.push({ id: 7000 + ossFiles.length + 1, fileName: file.fileName, fileSize: String(file.size), relationIds: Number(fields.relationIds), tableName: fields.tableName })
        decryptedCalls.push({ api: 'uploadDiaryFiles', relationIds: Number(fields.relationIds), files: files.map((file) => file.fileName) })
      } else if (fields.tableName === 'MainNotice') {
        for (const file of files) ossFiles.push({ id: 7000 + ossFiles.length + 1, fileName: file.fileName, fileSize: String(file.size), relationIds: Number(fields.relationIds), tableName: fields.tableName })
        noticeCalls.push({ api: 'uploadNoticeFiles', relationIds: Number(fields.relationIds), files: files.map((file) => file.fileName) })
      }
      data = 701
    } else if (apiPath === '/common/saveOneRecord' && url.searchParams.get('tblName') === 'MainSign') {
      data = { id: 501 }
    } else if (apiPath === '/main-sign/submit-audit') {
      const body = request.postDataJSON()
      assert.equal(body?.node?.autoPass, true, 'H5 打卡提交审核应传 autoPass: true')
      submitted = true
      data = {}
    } else if (apiPath === '/sign/logout') {
      data = null
    // ---- 岗位报名：视图 ----
    } else if (apiPath === '/common/getSomeRecords/ViewVerifyProcessInternshipPostMerge') {
      data = [
        { internshipPostId: 501, internshipId: 401, internshipPostName: '跨境电商运营', internshipPostCode: 'POST-A1', companyName: '某跨境电商有限公司', postTypeName: '运营岗', allPersonNum: 5, nowPersonNum: 2, salary: '3000-5000', isAudit: 1 },
        { internshipPostId: 502, internshipId: 401, internshipPostName: '数据标注', internshipPostCode: 'POST-A2', companyName: '某数据服务有限公司', postTypeName: '数据岗', allPersonNum: 3, nowPersonNum: 3, salary: '2500-3500', isAudit: 1 },
        { internshipPostId: 503, internshipId: 401, internshipPostName: '前端开发（H5）', internshipPostCode: 'POST-A3', companyName: '某信息科技有限公司', postTypeName: '技术岗', allPersonNum: 2, nowPersonNum: 0, salary: '4000-6000', isAudit: 1 }
      ]
    } else if (apiPath === '/common/getSomeRecords/ViewVerifyProcessRelStuInternshipPost') {
      const body = request.postDataJSON() || {}
      const postDetail = {
        501: { internshipPostName: '跨境电商运营', companyName: '某跨境电商有限公司' },
        502: { internshipPostName: '数据标注', companyName: '某数据服务有限公司' },
        503: { internshipPostName: '前端开发（H5）', companyName: '某信息科技有限公司' }
      }
      data = postApps
        .filter((a) => !body.internshipId || Number(body.internshipId) === a.internshipId)
        .map((a) => ({ ...postDetail[a.internshipPostId], internshipPostId: a.internshipPostId, relationId: a.relationId, isAudit: a.isAudit, verifyTypeId: 1 }))
    // ---- 岗位报名：报名 / 退回（参数 AES 密文，解密后记录以断言）----
    } else if (apiPath === '/internshipPost/StuSelPost') {
      const body = request.postDataJSON() || {}
      const studentId = Number(decryptKeyword(body.StudentId))
      const oldPostId = Number(decryptKeyword(body.oldPostId))
      const newPostId = Number(decryptKeyword(body.newPostId))
      decryptedCalls.push({ api: 'StuSelPost', studentId, oldPostId, newPostId })
      if (oldPostId === 0 && newPostId > 0) {
        assert.equal(studentId, 1001, '报名 StudentId 解密后应为当前学生')
        postApps.push({ relationId: 700 + postApps.length + 1, internshipId: 401, internshipPostId: newPostId, isAudit: 1, verifyTypeId: 1 })
        data = { relationId: 700 + postApps.length, isAudit: 1, verifyTypeId: 1 }
      } else {
        const idx = postApps.findIndex((a) => a.internshipPostId === oldPostId)
        if (idx >= 0) postApps.splice(idx, 1)
        data = { isAudit: 0 }
      }
    // ---- 选题：视图 ----
    } else if (apiPath === '/common/getSomeRecords/ViewRelTitleTeacherStudent') {
      const body = request.postDataJSON() || {}
      const sid = body.stuId || body.stu_id
      const topics = [
        { titleId: 601, id: 601, internshipId: 401, name: '基于 Vue3 的校园实训打卡系统', remarks: '设计并实现一个支持定位与拍照的实训打卡 H5。', teacherName: '陈老师', isAudit: 1, isLimit: 0, isDeleted: 0 },
        { titleId: 602, id: 602, internshipId: 401, name: '微信小程序商城实战', remarks: '从零开发一个带购物车与支付的小程序。', teacherName: '刘老师', isAudit: 1, isLimit: 0, isDeleted: 0 },
        { titleId: 603, id: 603, internshipId: 401, name: '已被他人选定的示例题目', remarks: '用于演示占用过滤。', teacherName: '刘老师', isAudit: 1, isLimit: 0, isDeleted: 0, stuId: 9999, studentName: '赵六' }
      ]
      if (sid) {
        data = topicSels.filter((t) => t.studentId === sid && t.isAudit === 1).map((t) => ({ titleId: t.titleId, id: t.titleId, relationId: t.relationId, stuId: t.studentId, isAudit: 1, isFinal: 1 }))
      } else {
        data = topics.filter((t) => !body.internshipId || Number(body.internshipId) === t.internshipId)
      }
    } else if (apiPath === '/common/getSomeRecords/ViewVerifyProcessRelTitleStudentMerge') {
      const body = request.postDataJSON() || {}
      const sid = body.stuId || body.stu_id
      const names = { 601: '基于 Vue3 的校园实训打卡系统', 602: '微信小程序商城实战', 603: '已被他人选定的示例题目' }
      data = topicSels
        .filter((t) => t.studentId === sid)
        .map((t) => ({ ...t, name: names[t.titleId], titleId: t.titleId, relationId: t.relationId }))
    } else if (apiPath === '/common/getSomeRecords/MainVerifyProcess') {
      const body = request.postDataJSON() || {}
      data = topicSels.filter((t) => t.relationId === Number(body.relationId)).map((t) => ({ id: t.verifyProcessId }))
    // ---- 选题 / 通用数据接口（表名 / ids 为 AES 密文）----
    } else if (apiPath === '/dataList/editOneNode') {
      const body = request.postDataJSON() || {}
      const table = decryptKeyword(body.keyWords)
      decryptedCalls.push({ api: 'editOneNode', table, node: body.node })
      if (table === 'MainVerifyProcess') {
        // 后端把 MainVerifyProcess 的变更统一转到 auditProcess：退回重填即把自动通过的行改回待提交
        const flow = leaveFlows.find((f) => f.verifyProcessId === Number(body.node.id))
        assert.ok(flow, '退回重填的审核行应存在')
        if (body.node.isAudit != null) flow.isAudit = body.node.isAudit
        data = { id: flow.verifyProcessId, isAudit: flow.isAudit }
      } else {
        assert.equal(table, 'RelTitleStudent', 'editOneNode 表名应解密为 RelTitleStudent')
        const relationId = ++topicSelSeq
        topicSels.push({ relationId, studentId: body.node.stuId, titleId: body.node.titleId, isAudit: -1, verifyProcessId: ++verifySeq })
        data = { id: relationId }
      }
    } else if (apiPath === '/dataList/delOneOrManyNodes') {
      const body = request.postDataJSON() || {}
      const table = decryptKeyword(body.keyWords)
      const ids = decryptKeyword(body.ids).split(',').map(Number)
      decryptedCalls.push({ api: 'delOneOrManyNodes', table, ids })
      if (table === 'MainVerifyProcess') {
        // 删除请假单前先清掉其审核行
        for (let i = leaveFlows.length - 1; i >= 0; i -= 1) {
          if (ids.includes(leaveFlows[i].verifyProcessId)) leaveFlows.splice(i, 1)
        }
      }
      if (table === 'RelTitleStudent') {
        for (const id of ids) {
          const idx = topicSels.findIndex((t) => t.relationId === id)
          if (idx >= 0) topicSels.splice(idx, 1)
        }
      }
      data = null
    } else if (apiPath === '/internshipProcess/auditProcess') {
      const node = JSON.parse((request.postDataJSON() || {}).node || '{}')
      const flow = leaveFlows.find((f) => f.verifyProcessId === Number(node.id))
      if (flow) {
        // 与后端 auditProcessOne 一致：本条固化为历史；退回时新建一条「待提交」行供学生修改后重提
        decryptedCalls.push({ api: 'auditProcess', node })
        flow.isAudit = node.isAudit
        flow.reason = node.reason ?? flow.reason
        flow.verifyUserId = String(node.verifyUserId)
        flow.verifyUserName = node.verifyUserId === 2001 ? '刘老师' : '陈老师'
        if (node.isAudit === 3) {
          leaveFlows.push({
            verifyProcessId: ++leaveFlowSeq, relationId: flow.relationId, leaveId: flow.leaveId, processId: flow.processId,
            createUserId: flow.createUserId, verifyUserId: flow.verifyUserId, isAudit: -1, reason: '',
            verifyTypeName: flow.verifyTypeName, verifyTypeId: flow.verifyTypeId, verifyUserName: null,
            createTime: dayAt(0, 10), updateTime: dayAt(0, 10)
          })
        }
        data = { id: flow.verifyProcessId, isAudit: flow.isAudit }
      } else {
        const diaryFlow = diaryFlows.find((f) => f.verifyProcessId === Number(node.id))
        if (diaryFlow) {
          decryptedCalls.push({ api: 'auditDiary', node })
          // 与后端 auditProcessMultiLevelRelationBiz 一致：通过必须带 0~100 的 score
          const score = Number(node.score)
          if (node.isAudit === 1 && (node.score == null || node.score === '' || !Number.isFinite(score) || score < 0 || score > 100)) {
            await route.fulfill({ status: 200, headers: corsHeaders, json: { status: 500, message: '日志审核通过必须填写 score' } })
            return
          }
          const diary = diaries.find((item) => item.id === diaryFlow.leaveId)
          diaryFlow.isAudit = node.isAudit
          diaryFlow.reason = node.reason ?? ''
          diaryFlow.verifyUserName = '陈老师'
          if (diary) {
            if (node.isAudit === 1) diary.totalScore = score
            if (node.isAudit === 3) diary.submit = false
            if (node.reason && node.isAudit >= 1) diary.remarks = node.reason
          }
          data = { id: diaryFlow.verifyProcessId, isAudit: diaryFlow.isAudit }
        } else {
          const sel = topicSels.find((t) => t.verifyProcessId === node.id)
          if (sel) sel.isAudit = node.isAudit
          data = { id: node.id, isAudit: node.isAudit }
        }
      }
    } else if (apiPath === '/internshipProcess/getLatestRejectedTitleSelection') {
      const { stuId } = JSON.parse((request.postDataJSON() || {}).node || '{}')
      data = topicSels.find((t) => t.studentId === stuId && t.isAudit === 2) || null
    } else if (apiPath === '/internshipProcess/acknowledgeRejectedTitleSelection') {
      const { relationId } = JSON.parse((request.postDataJSON() || {}).node || '{}')
      const idx = topicSels.findIndex((t) => t.relationId === relationId)
      if (idx >= 0) topicSels.splice(idx, 1)
      data = null
    } else {
      await route.fulfill({ status: 404, headers: corsHeaders, json: { status: 404, message: `未模拟接口 ${apiPath}` } })
      return
    }

    await route.fulfill({ status: 200, headers: corsHeaders, json: { status: 200, message: 'success', data } })
  })

  context.uploadCount = () => uploadCount
  context.remindCalls = () => remindCalls
  context.exportCalls = () => exportCalls
  context.decryptedCalls = () => decryptedCalls
  context.leaveState = () => ({ leaves, leaveFlows, submittedLeaveIds })
  context.diaryState = () => ({ diaries, diaryFlows, ossFiles, diarySubmits })
  context.noticeState = () => ({ notices, noticeReceivers, noticeCalls })
  return context
}

/** 老师（辅导员/指导老师）不应进入学生页：底部导航无「申请」「请假」「日志」，直接访问学生路由均被弹回查看页。 */
async function assertTeacherBlockedFromStudentPages(page, label) {
  for (const item of ['apply', 'checkin', 'leave', 'diary', 'inbox']) {
    assert.equal(await page.locator(`.mobile-nav a[href="#/${item}"]`).count(), 0, `${label}：底部导航不应出现「${item}」`)
  }
  for (const studentRoute of ['apply', 'checkin', 'leave', 'diary', 'inbox']) {
    await page.goto(`${baseUrl}/#/${studentRoute}`)
    await page.waitForURL('**/#/teacher', { timeout: 8000 }).catch(() => {})
    assert.ok(page.url().endsWith('#/teacher'), `${label}：访问 #/${studentRoute} 应被弹回查看页，实际停留在 ${page.url()}`)
  }
}

async function assertNoOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }))
  assert.ok(metrics.scrollWidth <= metrics.clientWidth + 1, `${label} 存在横向溢出: ${JSON.stringify(metrics)}`)
}

async function login(page) {
  await page.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await page.getByPlaceholder('请输入学号').fill('20240001')
  await page.getByPlaceholder('请输入密码').fill('123456')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await page.waitForURL('**/#/checkin')
  await page.getByText('前端开发').waitFor()
}

const failures = []

try {
  console.log('Checking desktop layout and workflow...')
  const desktop = await createContext({ width: 1440, height: 1000 }, { intTypeName: '校内实习' })
  const page = await desktop.newPage()
  page.on('console', message => {
    if (message.type() === 'error') failures.push(`desktop console: ${message.text()}`)
  })
  page.on('pageerror', error => failures.push(`desktop pageerror: ${error.message}`))

  await page.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await assertNoOverflow(page, '桌面登录页')
  await page.screenshot({ path: `${screenshotDir}desktop-login.png`, fullPage: true })
  await login(page)
  await assertNoOverflow(page, '桌面打卡页')
  // 校内实习：签到 + 签退；照片为建议项，不选照片也可提交
  assert.equal(await page.getByRole('button', { name: '签退', exact: true }).isDisabled(), true, '校内实习签到前签退应不可用')

  await page.getByRole('button', { name: '重新定位' }).click()
  await page.getByRole('button', { name: '允许定位' }).click()
  await page.getByText('定位成功').waitFor()
  // 定位后不展示裸经纬度：展示后端转换的文字地址 + 查看地图链接 + 内嵌小地图
  await page.locator('.location-value').getByText('上海市黄浦区南京东路街道人民广场').waitFor()
  assert.equal(await page.getByText('31.2304').count(), 0, '页面不应展示原始经纬度')
  assert.equal(await page.getByText('已获取定位').count(), 0, '文字地址到位后不应再显示「已获取定位」')
  const mapLink = page.getByRole('link', { name: '查看地图' })
  await mapLink.waitFor()
  assert.ok((await mapLink.getAttribute('href')).includes('amap.com'), '应生成高德地图链接')
  // 内嵌小地图图片应加载成功
  const miniMap = page.locator('img.location-map-img')
  await miniMap.waitFor()
  await page.waitForFunction(() => {
    const img = document.querySelector('img.location-map-img')
    return img && img.complete && img.naturalWidth > 0
  }, undefined, { timeout: 5000 })
  const miniMapSrc = await miniMap.getAttribute('src')
  assert.ok(miniMapSrc.includes('/main-sign/static-map?lat=31.230416'), '小地图应走后端静态地图接口')
  const submitButton = page.getByRole('button', { name: '提交签到' })
  await submitButton.waitFor()
  assert.equal(await submitButton.isEnabled(), true, '仅定位、未选照片时提交按钮应可用（照片为建议项）')
  await submitButton.click()
  await page.getByText('提交成功').waitFor()
  assert.equal(desktop.uploadCount(), 0, '未选照片时不应发起上传')
  // 「记录」页签：今日记录（待审核）+ 历史记录（昨日签退）
  await page.getByRole('button', { name: '记录' }).click()
  await page.getByText('待审核').waitFor()
  await page.getByText('更早').waitFor()
  await page.getByText(yesterdayIso.slice(0, 10)).waitFor()
  await page.screenshot({ path: `${screenshotDir}desktop-checkin.png`, fullPage: true })
  // 回到「打卡」页签：签退按钮可用（吸底栏）
  await page.getByRole('button', { name: '打卡' }).click()
  await page.getByRole('button', { name: '提交签退' }).waitFor()
  await page.getByRole('button', { name: '签退', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '签退', exact: true }).isEnabled(), true, '校内实习签到后签退应可用')

  await page.getByRole('link', { name: '个人信息' }).click()
  await page.getByRole('heading', { name: '个人信息' }).waitFor()
  await page.screenshot({ path: `${screenshotDir}desktop-profile.png`, fullPage: true })
  await page.getByRole('button', { name: '退出登录' }).click()
  await page.waitForURL('**/#/login')
  await desktop.close()

  console.log('Checking mobile layout and workflow...')
  const mobile = await createContext({ width: 390, height: 844 }, { intTypeName: '校外实习' })
  const mobilePage = await mobile.newPage()
  mobilePage.on('console', message => {
    if (message.type() === 'error') failures.push(`mobile console: ${message.text()}`)
  })
  mobilePage.on('pageerror', error => failures.push(`mobile pageerror: ${error.message}`))
  await login(mobilePage)
  await assertNoOverflow(mobilePage, '手机打卡页')
  // 校外实习：只需签到，选了照片则正常上传
  await mobilePage.getByText('校外实习只需签到，无需签退').waitFor()
  assert.equal(await mobilePage.getByRole('button', { name: '签退' }).count(), 0, '校外实习不应出现签退按钮')
  await mobilePage.screenshot({ path: `${screenshotDir}mobile-checkin.png`, fullPage: true })

  await mobilePage.getByRole('button', { name: '重新定位' }).click()
  await mobilePage.getByRole('button', { name: '允许定位' }).click()
  await mobilePage.getByText('定位成功').waitFor()
  await mobilePage.locator('input[type="file"]').setInputFiles({ name: 'scene.png', mimeType: 'image/png', buffer: pixelPng })
  await mobilePage.getByRole('button', { name: '提交签到' }).click()
  await mobilePage.getByText('提交成功').waitFor()
  assert.equal(mobile.uploadCount(), 1, '选择了照片应上传一次')
  assert.equal(await mobilePage.getByRole('button', { name: '签退' }).count(), 0, '校外实习签到后仍不应出现签退按钮')
  await mobilePage.getByText('已签到，无需签退').waitFor()

  await mobilePage.getByRole('link', { name: '个人' }).click()
  await assertNoOverflow(mobilePage, '手机个人页')
  await mobilePage.screenshot({ path: `${screenshotDir}mobile-profile.png`, fullPage: true })
  await mobile.close()

  console.log('Checking student (H5) internship apply view...')
  const actx = await createContext({ width: 390, height: 900 }, { intTypeName: '校外实习' })
  const aPage = await actx.newPage()
  aPage.on('console', message => {
    if (message.type() === 'error') failures.push(`apply console: ${message.text()}`)
  })
  aPage.on('pageerror', error => failures.push(`apply pageerror: ${error.message}`))
  await aPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await aPage.getByPlaceholder('请输入学号').fill('20240001')
  await aPage.getByPlaceholder('请输入密码').fill('123456')
  await aPage.getByRole('button', { name: '登录', exact: true }).click()
  await aPage.waitForURL('**/#/checkin')
  // 底部导航点「申请」进入自主实习申请页
  // 底部导航点「申请」进入自主实习申请页
  await aPage.getByRole('link', { name: '申请' }).click()
  await aPage.waitForURL('**/#/apply')
  await aPage.getByText('软件工程实训').waitFor()
  await assertNoOverflow(aPage, '手机申请页')

  // ── 申请页容器：类型页签按项目开放流程显示，默认选中第一个「岗位报名」 ──
  const typeTabs = await aPage.locator('.apply-types button').allTextContents()
  assert.deepEqual(typeTabs, ['岗位报名', '选题', '自主申报'], `类型页签应为三种，实际 ${typeTabs.join('/')}`)
  assert.equal(await aPage.locator('.apply-types button.active').textContent(), '岗位报名', '默认应选中岗位报名')

  // ── 岗位报名（校外）：满员岗位不显示 → 报名需确认 → 参数经 AES 加密 → 已选出现 ──
  await aPage.getByText('前端开发（H5）').first().waitFor()
  assert.equal(await aPage.locator('.card').count(), 2, '可选岗位应为 2 个（已满的数据标注不显示）')
  assert.equal(await aPage.getByText('数据标注').count(), 0, '满员岗位不应出现')
  await aPage.screenshot({ path: `${screenshotDir}mobile-apply-posts.png`, fullPage: true })
  const beforeCalls = actx.decryptedCalls().length
  await aPage.locator('.card', { hasText: '前端开发' }).getByRole('button', { name: '报名' }).click()
  await aPage.getByRole('heading', { name: '确认报名' }).waitFor()
  assert.equal(actx.decryptedCalls().length, beforeCalls, '确认前不应调用报名接口')
  await aPage.getByRole('button', { name: '确定报名' }).click()
  await aPage.getByText('报名成功').waitFor()
  await aPage.locator('.card', { hasText: '前端开发' }).first().waitFor()
  const selCall = actx.decryptedCalls().filter((c) => c.api === 'StuSelPost').pop()
  assert.deepEqual(selCall, { api: 'StuSelPost', studentId: 1001, oldPostId: 0, newPostId: 503 }, '报名参数应正确加密并被后端解密')
  assert.ok((await aPage.locator('.panel-tabs button.active').textContent()).includes('已选'), '报名后应切到已选')
  await aPage.getByText('审核通过').first().waitFor()
  // 已有通过记录 → 可选锁定
  await aPage.locator('.panel-tabs button', { hasText: '可选岗位' }).click()
  await aPage.getByText('已有通过的岗位，无需再选').waitFor()
  // 自动通过的可退回
  await aPage.locator('.panel-tabs button', { hasText: '已选' }).click()
  await aPage.getByRole('button', { name: '退回报名' }).click()
  await aPage.getByRole('button', { name: '确定退回' }).click()
  await aPage.getByText('已退回').waitFor()
  await aPage.getByText('还没有报名岗位').waitFor()
  const rollbackCall = actx.decryptedCalls().filter((c) => c.api === 'StuSelPost').pop()
  assert.deepEqual(rollbackCall, { api: 'StuSelPost', studentId: 1001, oldPostId: 503, newPostId: 0 }, '退回应以 oldPostId=岗位、newPostId=0 调用')

  // ── 选题（校内）：被占用题目过滤 → 选择（表名加密）→ 提交（待审核）→ 取消 ──
  await aPage.locator('.apply-types button', { hasText: '选题' }).click()
  await aPage.getByText('基于 Vue3 的校园实训打卡系统').first().waitFor()
  assert.equal(await aPage.locator('.card').count(), 2, '可选题目应为 2 个（被他人占用的不显示）')
  await aPage.screenshot({ path: `${screenshotDir}mobile-apply-topics.png`, fullPage: true })
  await aPage.locator('.card', { hasText: 'Vue3' }).getByRole('button', { name: '选择' }).click()
  await aPage.locator('.dialog--confirm').getByRole('button', { name: '确定', exact: true }).click()
  await aPage.getByText('选择成功').waitFor()
  const editCall = actx.decryptedCalls().filter((c) => c.api === 'editOneNode').pop()
  assert.deepEqual(editCall, { api: 'editOneNode', table: 'RelTitleStudent', node: { stuId: 1001, titleId: 601, topicReasons: '' } }, '选题应以加密表名保存 RelTitleStudent')
  await aPage.locator('.panel-tabs button', { hasText: '已选' }).click()
  await aPage.locator('.card', { hasText: 'Vue3' }).first().waitFor()
  await aPage.getByText('待提交').first().waitFor()
  await aPage.getByRole('button', { name: '提交', exact: true }).click()
  await aPage.locator('.dialog--confirm').getByRole('button', { name: '确定提交' }).click()
  await aPage.getByText('已提交').waitFor()
  await aPage.getByText('待审核').first().waitFor()
  assert.equal(await aPage.getByRole('button', { name: '提交', exact: true }).count(), 0, '提交后不应再有提交按钮')
  // 再选一个候选后取消
  await aPage.locator('.panel-tabs button', { hasText: '可选题目' }).click()
  await aPage.locator('.card', { hasText: '小程序' }).getByRole('button', { name: '选择' }).click()
  await aPage.locator('.dialog--confirm').getByRole('button', { name: '确定', exact: true }).click()
  await aPage.getByText('选择成功').waitFor()
  await aPage.locator('.panel-tabs button', { hasText: '已选' }).click()
  await aPage.locator('.card', { hasText: '小程序' }).first().waitFor()
  await aPage.locator('.card', { hasText: '小程序' }).getByRole('button', { name: '取消选题' }).click()
  await aPage.locator('.dialog--confirm').getByRole('button', { name: '确定取消' }).click()
  await aPage.getByText('已取消').waitFor()
  assert.equal(await aPage.locator('.card').count(), 1, '取消后已选应只剩 1 个')
  const delCall = actx.decryptedCalls().filter((c) => c.api === 'delOneOrManyNodes' && c.table === 'RelTitleStudent').pop()
  assert.ok(delCall && delCall.ids.length === 1, '取消选题应以加密表名删除 RelTitleStudent')
  await assertNoOverflow(aPage, '选题页签')

  // ── 切到自主申报：原有填表流程不受影响 ──
  await aPage.locator('.apply-types button', { hasText: '自主申报' }).click()
  await aPage.getByPlaceholder('请输入实习单位名称').waitFor()
  await aPage.getByRole('button', { name: '提交申请' }).waitFor()
  // 填表并提交
  await aPage.locator('input.input').first().fill('合肥某科技有限公司')
  await aPage.locator('input.input').nth(1).fill('前端实习生')
  await aPage.locator('input.input').nth(2).fill('安徽省合肥市高新区望江西路 100 号')
  await aPage.locator('textarea.input').fill('导师推荐，实习 3 个月')
  await aPage.getByRole('button', { name: '提交申请' }).click()
  await aPage.getByText('提交成功').waitFor()
  // 记录卡刷新出现：待审核 + 联系人 + 填写内容回显
  await aPage.getByText('待审核', { exact: true }).first().waitFor()
  await aPage.getByText('合肥某科技有限公司').waitFor()
  await aPage.getByText('李老师').waitFor()
  await aPage.getByText('陈辅导员').waitFor()
  await aPage.screenshot({ path: `${screenshotDir}mobile-apply.png`, fullPage: true })
  console.log('Student (H5) internship apply view passed.')

  // ── 学生请假：新增（免审核项目自动通过）→ 退回重填 → 提交草稿 → 进度 → 删除 ──
  console.log('Checking student (H5) leave view...')
  const lctx = await createContext({ width: 390, height: 900 }, { leave: true })
  const lPage = await lctx.newPage()
  lPage.on('console', message => {
    if (message.type() === 'error') failures.push(`leave console: ${message.text()}`)
  })
  lPage.on('pageerror', error => failures.push(`leave pageerror: ${error.message}`))
  await lPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await lPage.getByPlaceholder('请输入学号').fill('20240001')
  await lPage.getByPlaceholder('请输入密码').fill('123456')
  await lPage.getByRole('button', { name: '登录', exact: true }).click()
  await lPage.waitForURL('**/#/checkin')
  await lPage.getByRole('link', { name: '请假' }).click()
  await lPage.waitForURL('**/#/leave')
  await lPage.locator('.card').first().waitFor()
  const leaveStatuses = (await lPage.locator('.card .status-tag').allTextContents()).map((text) => text.trim()).sort()
  assert.deepEqual([...leaveStatuses].sort(), ['待审核', '待提交'].sort(), `请假列表应含待提交与待审核，实际 ${leaveStatuses.join('/')}`)
  assert.equal((await lPage.locator('.action-bar__status').textContent()).trim(), '可请假实习 2 项', '吸底栏应显示可请假实习数量')
  await assertNoOverflow(lPage, '手机请假页')
  // 新增：选免审核的校内项目 → 保存并提交 → 系统自动通过
  await lPage.getByRole('button', { name: '新增请假' }).click()
  await lPage.getByRole('heading', { name: '新增请假' }).waitFor()
  await lPage.locator('select.select').selectOption({ index: 2 })
  await lPage.locator('input[type="datetime-local"]').nth(0).fill('2027-01-05T09:00')
  await lPage.locator('input[type="datetime-local"]').nth(1).fill('2027-01-05T18:00')
  await lPage.locator('textarea.textarea').fill('参加校内招聘会')
  await assertNoOverflow(lPage, '手机请假表单')
  await lPage.getByRole('button', { name: '保存并提交' }).click()
  await lPage.getByText('已自动通过').waitFor()
  const createdLeave = lctx.leaveState().leaves.at(-1)
  assert.equal(createdLeave.remarks, '参加校内招聘会', '请假单原因应保存')
  assert.equal(createdLeave.verifyTypeId, 1, '请假单应带上项目的审核级别（免审核）')
  assert.ok(createdLeave.startTime === '2027-01-05 09:00:00', `开始时间应为 yyyy-MM-dd HH:mm:ss，实际 ${createdLeave.startTime}`)
  assert.deepEqual(lctx.leaveState().submittedLeaveIds, [createdLeave.id], '保存并提交应提交刚保存的请假单')
  await lPage.locator('.card', { hasText: '参加校内招聘会' }).getByRole('button', { name: '退回重填' }).waitFor()
  // 退回重填：以加密表名把自动通过的审核行改回待提交
  await lPage.locator('.card', { hasText: '参加校内招聘会' }).getByRole('button', { name: '退回重填' }).click()
  await lPage.getByRole('button', { name: '退回', exact: true }).click()
  await lPage.getByText('已退回').waitFor()
  await lPage.locator('.card', { hasText: '参加校内招聘会' }).getByRole('button', { name: '提交', exact: true }).waitFor()
  const leaveRollbackCall = lctx.decryptedCalls().filter((call) => call.api === 'editOneNode' && call.table === 'MainVerifyProcess').pop()
  assert.equal(leaveRollbackCall?.node?.isAudit, -1, '退回重填应把审核行改为待提交')
  // 提交草稿 → 待审核（需辅导员审核）
  await lPage.locator('.card', { hasText: '身体不适' }).getByRole('button', { name: '提交', exact: true }).click()
  await lPage.getByRole('button', { name: '确定提交' }).click()
  await lPage.getByText('等待老师审核').waitFor()
  // 提示先于列表刷新出现，等卡片状态刷新后再断言
  await lPage.locator('.card', { hasText: '身体不适' }).getByText('待审核', { exact: true }).waitFor({ timeout: 8000 })
  assert.equal((await lPage.locator('.card', { hasText: '身体不适' }).locator('.status-tag').textContent()).trim(), '待审核', '提交后应为待审核')
  // 审核进度
  await lPage.locator('.card', { hasText: '家中有急事' }).getByRole('button', { name: '进度' }).click()
  await lPage.locator('.dialog h2', { hasText: '审核进度' }).waitFor()
  await lPage.getByText('等待审核中').waitFor()
  await lPage.screenshot({ path: `${screenshotDir}mobile-leave-progress.png` })
  await lPage.getByRole('button', { name: '关闭' }).click()
  // 删除已退回的请假单：先清审核行，再删请假单
  await lPage.locator('.card', { hasText: '参加校内招聘会' }).getByRole('button', { name: '删除' }).click()
  await lPage.getByRole('button', { name: '确定删除' }).click()
  await lPage.getByText('已删除').waitFor()
  const leaveDeleteCalls = lctx.decryptedCalls().filter((call) => call.api === 'delOneOrManyNodes' && call.table === 'MainVerifyProcess')
  assert.equal(leaveDeleteCalls.length, 1, '删除带审核行的请假单应先清审核行')
  assert.equal(leaveDeleteCalls[0].ids.length, 1, '应只删该请假单的审核行')
  assert.ok(lctx.leaveState().leaves.find((item) => item.id === createdLeave.id)?.isDeleted, '请假单应被软删除')
  await lPage.screenshot({ path: `${screenshotDir}mobile-leave.png`, fullPage: true })
  // 学生访问审核页应被弹回
  await lPage.goto(`${baseUrl}/#/audit`)
  await lPage.waitForURL('**/#/checkin', { timeout: 8000 }).catch(() => {})
  assert.ok(lPage.url().endsWith('#/checkin'), '学生访问 #/audit 应被弹回打卡页')
  await lctx.close()
  console.log('Student (H5) leave view passed.')

  // ── 学生日志：写第 5 期 → 保存草稿（附件挂到日志 id）→ 提交 → 待批阅 ──
  console.log('Checking student (H5) diary view...')
  const rctx = await createContext({ width: 390, height: 900 }, { leave: true })
  const rPage = await rctx.newPage()
  rPage.on('console', message => {
    if (message.type() === 'error') failures.push(`diary console: ${message.text()}`)
  })
  rPage.on('pageerror', error => failures.push(`diary pageerror: ${error.message}`))
  await rPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await rPage.getByPlaceholder('请输入学号').fill('20240001')
  await rPage.getByPlaceholder('请输入密码').fill('123456')
  await rPage.getByRole('button', { name: '登录', exact: true }).click()
  await rPage.waitForURL('**/#/checkin')
  await rPage.getByRole('link', { name: '日志' }).click()
  await rPage.waitForURL('**/#/diary')
  await rPage.locator('.card').first().waitFor()
  const periodStatuses = (await rPage.locator('.card .status-tag').allTextContents()).map((text) => text.trim())
  assert.deepEqual(periodStatuses, ['待审核', '待审核', '未提交'], `第 3~5 期状态应为 待审核/待审核/未提交，实际 ${periodStatuses.join('/')}`)
  await assertNoOverflow(rPage, '手机日志页')
  await rPage.locator('.card', { hasText: '第 5 期' }).getByRole('button', { name: '写日志' }).click()
  await rPage.getByPlaceholder('请输入日志标题').fill('第五周：项目复盘')
  await rPage.getByPlaceholder('请记录本期的实习内容、收获与反思').fill('完成了项目复盘文档，整理了三条改进建议。')
  await rPage.locator('input[type="file"]').setInputFiles({ name: '复盘.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 mock') })
  await rPage.getByRole('button', { name: '保存草稿' }).click()
  await rPage.getByText('草稿已保存').waitFor()
  const diaryDraft = rctx.diaryState().diaries.find((item) => item.periodId === 2105)
  assert.ok(diaryDraft && diaryDraft.submit === false && diaryDraft.relationId === 301 && diaryDraft.title === '第五周：项目复盘', '草稿应以 submit=false 保存到第 5 期')
  const diaryUpload = rctx.decryptedCalls().filter((call) => call.api === 'uploadDiaryFiles').pop()
  assert.ok(diaryUpload && diaryUpload.relationIds === diaryDraft.id && diaryUpload.files[0] === '复盘.pdf', '附件应以 main_diary 挂到日志 id')
  await rPage.locator('.card', { hasText: '第五周：项目复盘' }).getByRole('button', { name: '继续编辑' }).click()
  await rPage.locator('.file-item', { hasText: '复盘.pdf' }).getByRole('link', { name: '下载' }).waitFor()
  await rPage.getByRole('button', { name: '提交', exact: true }).click()
  await rPage.getByRole('button', { name: '确定提交' }).click()
  await rPage.getByText('提交成功').waitFor()
  await rPage.locator('.card', { hasText: '第五周：项目复盘' }).getByText('待审核', { exact: true }).waitFor()
  assert.equal(rctx.diaryState().diarySubmits.at(-1).submit, true, '提交应传 submit=true')
  assert.equal(rctx.diaryState().diaryFlows.find((flow) => flow.leaveId === diaryDraft.id).isAudit, 0, '提交后审核行应为待审核')
  await rPage.locator('.card', { hasText: '第四周：客户服务与复盘' }).getByRole('button', { name: '进度' }).click()
  await rPage.locator('.dialog h2', { hasText: '审核进度' }).waitFor()
  await rPage.getByText('等待审核中').waitFor()
  await rPage.getByRole('button', { name: '关闭' }).click()
  await rPage.locator('.card', { hasText: '第四周：客户服务与复盘' }).getByRole('button', { name: '查看' }).click()
  await rPage.getByRole('heading', { name: '第 4 期日志' }).waitFor()
  await rPage.screenshot({ path: `${screenshotDir}mobile-diary.png` })
  await rctx.close()
  console.log('Student (H5) diary view passed.')

  console.log('Checking teacher (H5) check-in view...')
  const tctx = await createContext({ width: 390, height: 900 }, { intTypeName: '校外实习', teacher: true })
  const tPage = await tctx.newPage()
  tPage.on('console', message => {
    if (message.type() === 'error') failures.push(`teacher console: ${message.text()}`)
  })
  tPage.on('pageerror', error => failures.push(`teacher pageerror: ${error.message}`))
  await tPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await tPage.getByPlaceholder('请输入学号').fill('Laoshi1')
  await tPage.getByPlaceholder('请输入密码').fill('123456')
  await tPage.getByRole('button', { name: '登录', exact: true }).click()
  await tPage.waitForURL('**/#/teacher')
  await tPage.getByText('张三').first().waitFor()
  await assertNoOverflow(tPage, '手机老师查看页')
  // 身份卡与汇总
  await tPage.getByText('辅导员', { exact: true }).first().waitFor()
  await tPage.getByText('已签到（无需签退）').waitFor()
  await tPage.locator('.status-tag--bad').first().waitFor()
  await tPage.screenshot({ path: `${screenshotDir}mobile-teacher.png`, fullPage: true })
  // 出勤状态页签：未打卡 → 只有王五；已打卡 → 张三李四；全部 → 三人
  await tPage.getByRole('button', { name: '未打卡', exact: true }).click()
  await tPage.getByText('王五').waitFor()
  await tPage.waitForTimeout(400)
  assert.equal(await tPage.getByText('张三').count(), 0, '未打卡页签不应显示张三')
  await tPage.getByRole('button', { name: '已打卡', exact: true }).click()
  await tPage.getByText('张三').waitFor()
  await tPage.waitForTimeout(400)
  assert.equal(await tPage.getByText('王五').count(), 0, '已打卡页签不应显示王五')
  await tPage.getByRole('button', { name: '全部', exact: true }).click()
  await tPage.getByText('王五').waitFor()
  // 学号/工号筛选（筛选面板默认收纳，先展开）
  await tPage.locator('.filter-toggle').click()
  await tPage.getByPlaceholder('输入学号/工号').fill('20240002')
  await tPage.getByRole('button', { name: '刷新' }).click()
  await tPage.getByText('李四').waitFor()
  await tPage.waitForTimeout(400)
  assert.equal(await tPage.getByText('张三').count(), 0, '学号筛选后不应显示张三')
  await tPage.getByPlaceholder('输入学号/工号').fill('')
  await tPage.getByRole('button', { name: '刷新' }).click()
  await tPage.getByText('王五').waitFor()
  // 筛选面板展开态（窄屏检查用）
  await tPage.screenshot({ path: `${screenshotDir}mobile-teacher-filters.png`, fullPage: true })
  // 导出实习信息：应带 viewRole=COUNSELOR 并触发 xlsx 下载
  const downloadPromise = tPage.waitForEvent('download')
  await tPage.getByRole('button', { name: '导出实习信息' }).click()
  const download = await downloadPromise
  assert.ok(download.suggestedFilename().endsWith('.xlsx'), `导出文件应为 xlsx，实际 ${download.suggestedFilename()}`)
  assert.ok(download.suggestedFilename().includes('辅导员'), `导出文件名应含当前身份，实际 ${download.suggestedFilename()}`)
  await tPage.getByText('导出成功，已开始下载').waitFor()
  assert.equal(tctx.exportCalls(), 1, '应调用一次导出接口')
  // 打卡明细弹窗：地址 / 照片 / 时间
  const tRow = tPage.locator('.student-item', { hasText: '张三' }).first()
  await tRow.click()
  await tPage.getByRole('heading', { name: '当日打卡明细' }).waitFor()
  await tPage.getByText('上海市黄浦区南京东路街道延安高架路凯迪拉克·上海音乐厅').waitFor()
  await tPage.getByRole('link', { name: '查看照片' }).waitFor()
  await tPage.screenshot({ path: `${screenshotDir}mobile-teacher-detail.png` })
  await tPage.getByRole('button', { name: '关闭' }).click()
  await tPage.waitForTimeout(300)
  // 「提醒」页签：未打卡名单（电话）
  await tPage.getByRole('button', { name: '提醒', exact: true }).click()
  await tPage.getByText('未打卡学生名单').waitFor()
  await tPage.getByText('共 1 名学生未完成打卡，可直接拨打下方电话').waitFor()
  const tel = tPage.getByRole('link', { name: /1\d{10}/ })
  await tel.waitFor().catch(() => {})
  await tPage.getByText('未登记', { exact: true }).waitFor()
  await tPage.screenshot({ path: `${screenshotDir}mobile-teacher-dialog.png` })
  await tPage.getByRole('button', { name: '发送系统提醒' }).click()
  // 先弹确认；确认前不得调用发送接口（手机端防误触，与 PC 端一致）
  await tPage.getByRole('heading', { name: '提醒未打卡' }).waitFor()
  await tPage.getByText('未完成签到或签退的 1 名学生发送系统提醒').waitFor()
  assert.equal(tctx.remindCalls(), 0, '确认前不应调用发送提醒接口')
  await tPage.screenshot({ path: `${screenshotDir}mobile-teacher-confirm.png` })
  await tPage.getByRole('button', { name: '发送提醒', exact: true }).click()
  await tPage.getByText('提醒已预览（未实际发送）：目标 1 人，跳过无账号 2 人').waitFor()
  assert.equal(tctx.remindCalls(), 1, '确认后应调用一次发送提醒接口')
  // 回归：辅导员不得进入学生页（申请实习 / 打卡），直接访问也应被守卫弹回
  await assertTeacherBlockedFromStudentPages(tPage, '辅导员')
  console.log('Teacher (H5) check-in view passed.')

  console.log('Checking school teacher (H5) check-in view at 360px...')
  // 360px 为常见安卓宽度，用它验证老师页的窄屏适配（辅导员用例用 390px）
  const sctx = await createContext({ width: 360, height: 780 }, { teacher: 'school' })
  const sPage = await sctx.newPage()
  sPage.on('console', message => {
    if (message.type() === 'error') failures.push(`school teacher console: ${message.text()}`)
  })
  sPage.on('pageerror', error => failures.push(`school teacher pageerror: ${error.message}`))
  await sPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await sPage.getByPlaceholder('请输入学号').fill('Laoshi2')
  await sPage.getByPlaceholder('请输入密码').fill('123456')
  await sPage.getByRole('button', { name: '登录', exact: true }).click()
  await sPage.waitForURL('**/#/teacher')
  // 身份类别「校内老师」无辖班级绑定，应按指导老师链路识别，并自动选中唯一指导项目
  await sPage.locator('.overview__role').getByText('指导老师').waitFor()
  await sPage.getByText('张三').first().waitFor()
  await assertNoOverflow(sPage, '窄屏指导老师查看页')
  await sPage.screenshot({ path: `${screenshotDir}mobile-school-teacher.png`, fullPage: true })
  // 筛选面板展开态不溢出
  await sPage.locator('.filter-toggle').click()
  await sPage.locator('.filter-grid').waitFor({ state: 'visible' })
  await assertNoOverflow(sPage, '窄屏筛选面板展开')
  await sPage.screenshot({ path: `${screenshotDir}mobile-school-teacher-filters.png`, fullPage: true })
  await sPage.locator('.filter-toggle').click()
  // 导出：应带 viewRole=SCHOOL_TEACHER，文件名含当前身份
  const sDownloadPromise = sPage.waitForEvent('download')
  await sPage.getByRole('button', { name: '导出实习信息' }).click()
  const sDownload = await sDownloadPromise
  assert.ok(sDownload.suggestedFilename().includes('指导老师'), `导出文件名应含当前身份，实际 ${sDownload.suggestedFilename()}`)
  // 提醒页签（窄屏吸底栏）
  await sPage.getByRole('button', { name: '提醒', exact: true }).click()
  await sPage.getByText('未打卡学生名单').waitFor()
  await sPage.getByText('王五').waitFor()
  await assertNoOverflow(sPage, '窄屏提醒页签')
  await sPage.screenshot({ path: `${screenshotDir}mobile-school-teacher-remind.png` })
  await assertTeacherBlockedFromStudentPages(sPage, '指导老师')
  console.log('School teacher (H5) check-in view passed.')

  console.log('Checking counselor without bound classes (H5)...')
  const uctx = await createContext({ width: 360, height: 780 }, { teacher: 'unbound' })
  const uPage = await uctx.newPage()
  uPage.on('pageerror', error => failures.push(`unbound counselor pageerror: ${error.message}`))
  await uPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await uPage.getByPlaceholder('请输入学号').fill('Laoshi3')
  await uPage.getByPlaceholder('请输入密码').fill('123456')
  await uPage.getByRole('button', { name: '登录', exact: true }).click()
  await uPage.waitForURL('**/#/teacher')
  // 仍是老师身份（能进查看页），但没有辖班级：应给出明确的配置指引
  await uPage.getByRole('heading', { name: '当前账号暂无关联班级' }).waitFor()
  await uPage.getByText('请先在「辅导员班级对应」中为该账号配置所辖班级').waitFor()
  assert.equal(await uPage.getByText('正在识别身份').count(), 0, '不应停在「正在识别身份」')
  await assertNoOverflow(uPage, '窄屏辅导员无班级空状态')
  await uPage.screenshot({ path: `${screenshotDir}mobile-counselor-unbound.png` })
  console.log('Counselor without bound classes (H5) passed.')

  // ── 辅导员请假审核：范围由审核人数据决定；通过 / 退回已通过 ──
  console.log('Checking teacher (H5) leave audit view...')
  const vctx = await createContext({ width: 360, height: 780 }, { teacher: true })
  const vPage = await vctx.newPage()
  vPage.on('console', message => {
    if (message.type() === 'error') failures.push(`audit console: ${message.text()}`)
  })
  vPage.on('pageerror', error => failures.push(`audit pageerror: ${error.message}`))
  await vPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await vPage.getByPlaceholder('请输入学号').fill('Laoshi1')
  await vPage.getByPlaceholder('请输入密码').fill('123456')
  await vPage.getByRole('button', { name: '登录', exact: true }).click()
  await vPage.waitForURL('**/#/teacher')
  await vPage.getByRole('link', { name: '审核' }).click()
  await vPage.waitForURL('**/#/audit')
  await vPage.locator('.card').first().waitFor()
  // 待我审核只有分配给辅导员的「家中有急事」；分配给指导老师（2002）的记录不可见
  assert.equal((await vPage.locator('.panel-tabs__badge').first().textContent()).trim(), '1', '待我审核应只含审核人包含当前用户的请假')
  assert.equal(await vPage.locator('.card', { hasText: '指导老师待审' }).count(), 0, '审核人不包含当前用户的请假不应显示')
  const flowQueries = vctx.decryptedCalls().filter((call) => call.api === 'getSomeRecords' && call.view === 'ViewLeaveAuditFlow')
  assert.ok(flowQueries.some((call) => call.reg?.verifyUserId === 'fi()' && String(call.searchKey?.verifyUserId) === '2001'), '应按「审核人包含我」(FIND_IN) 加密查询审核行')
  assert.ok(flowQueries.some((call) => call.reg?.leaveId === '()' && Array.isArray(String(call.searchKey?.leaveId).split(','))), '应按请假单 id 列表 (IN) 取全部审核行')
  await assertNoOverflow(vPage, '窄屏审核页')
  // 审核通过
  await vPage.locator('.card', { hasText: '家中有急事' }).getByRole('button', { name: '审核', exact: true }).click()
  await vPage.locator('.dialog h2', { hasText: '请假审核' }).waitFor()
  await vPage.locator('textarea.textarea').fill('同意，注意休息')
  await assertNoOverflow(vPage, '窄屏审核弹窗')
  await vPage.screenshot({ path: `${screenshotDir}mobile-audit-dialog.png` })
  await vPage.getByRole('button', { name: '确定审核' }).click()
  await vPage.getByText('审核完成：审核通过').waitFor()
  await vPage.getByText('当前没有待你审核的请假').waitFor()
  const auditCall = vctx.decryptedCalls().filter((call) => call.api === 'auditProcess').pop()
  assert.equal(auditCall.node.isAudit, 1, '审核通过应传 isAudit=1')
  assert.equal(auditCall.node.verifyUserId, 2001, '审核应带当前用户 id')
  assert.equal(auditCall.node.reason, '同意，注意休息', '审核应带理由')
  // 已处理：刚通过的 + 预置的不通过 / 已通过
  await vPage.getByRole('button', { name: /已处理/ }).click()
  await vPage.locator('.card').first().waitFor()
  const doneStatuses = (await vPage.locator('.card .status-tag').allTextContents()).map((text) => text.trim())
  assert.ok(doneStatuses.includes('审核通过') && doneStatuses.includes('审核不通过'), `已处理应含通过与不通过，实际 ${doneStatuses.join('/')}`)
  // 退回已通过：只有一个选项，提交后退回并生成新的待提交行
  const passedLeaveId = vctx.leaveState().leaves.find((item) => item.remarks === '参加企业面试')?.id
  await vPage.locator('.card', { hasText: '参加企业面试' }).getByRole('button', { name: '退回', exact: true }).click()
  await vPage.locator('.dialog h2', { hasText: '退回已通过的请假' }).waitFor()
  assert.equal(await vPage.locator('.segment__btn').count(), 1, '退回已通过时只应有「退回修改」一个选项')
  await vPage.getByRole('button', { name: '确定退回' }).click()
  await vPage.getByText('审核完成：退回修改').waitFor()
  const backFlows = vctx.leaveState().leaveFlows.filter((flow) => flow.leaveId === passedLeaveId)
  assert.ok(backFlows.some((flow) => flow.isAudit === 3) && backFlows.some((flow) => flow.isAudit === -1), '退回后应保留退回记录并生成待提交行')
  await vPage.screenshot({ path: `${screenshotDir}mobile-audit.png`, fullPage: true })
  // 辅导员不是校内导师：日志批阅为空状态
  await vPage.getByRole('button', { name: '日志批阅' }).click()
  await vPage.getByText('当前没有待批阅的日志').waitFor()
  await assertTeacherBlockedFromStudentPages(vPage, '辅导员（审核页）')
  await vctx.close()
  console.log('Teacher (H5) leave audit view passed.')

  // ── 指导老师：只看到分配给自己的请假 ──
  console.log('Checking school teacher (H5) leave audit view...')
  const wctx = await createContext({ width: 360, height: 780 }, { teacher: 'school' })
  const wPage = await wctx.newPage()
  wPage.on('pageerror', error => failures.push(`school audit pageerror: ${error.message}`))
  await wPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await wPage.getByPlaceholder('请输入学号').fill('Laoshi2')
  await wPage.getByPlaceholder('请输入密码').fill('123456')
  await wPage.getByRole('button', { name: '登录', exact: true }).click()
  await wPage.waitForURL('**/#/teacher')
  await wPage.getByRole('link', { name: '审核' }).click()
  await wPage.waitForURL('**/#/audit')
  await wPage.locator('.card', { hasText: '指导老师待审' }).waitFor()
  assert.equal(await wPage.locator('.card').count(), 1, '指导老师应只看到审核人为自己的请假')
  await wPage.locator('.overview__role').getByText('指导老师').waitFor()
  await assertNoOverflow(wPage, '窄屏指导老师审核页')
  await wctx.close()
  console.log('School teacher (H5) leave audit view passed.')

  // ── 指导老师：日志批阅（通过必须评分；批阅后回到仍有待批阅的期次）──
  console.log('Checking school teacher (H5) diary review view...')
  const yctx = await createContext({ width: 360, height: 780 }, { teacher: 'school' })
  const yPage = await yctx.newPage()
  yPage.on('console', message => {
    if (message.type() === 'error') failures.push(`diary review console: ${message.text()}`)
  })
  yPage.on('pageerror', error => failures.push(`diary review pageerror: ${error.message}`))
  await yPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await yPage.getByPlaceholder('请输入学号').fill('Laoshi2')
  await yPage.getByPlaceholder('请输入密码').fill('123456')
  await yPage.getByRole('button', { name: '登录', exact: true }).click()
  await yPage.waitForURL('**/#/teacher')
  await yPage.getByRole('link', { name: '审核' }).click()
  await yPage.waitForURL('**/#/audit')
  await yPage.getByRole('button', { name: '日志批阅' }).click()
  await yPage.locator('.panel .card').first().waitFor()
  // 默认落在当前期（第 4 期），该期只有张三待批阅
  assert.equal((await yPage.locator('.panel-tabs__badge').first().textContent()).trim(), '1', '第 4 期待批阅应只有张三')
  assert.ok((await yPage.locator('.panel__filters select').last().locator('option:checked').textContent()).includes('第 4 期'), '默认应落在当前期')
  await yPage.locator('.panel .card').getByRole('button', { name: '批阅' }).click()
  await yPage.locator('.dialog h2', { hasText: '批阅日志' }).waitFor()
  await yPage.getByRole('button', { name: '确定批阅' }).click()
  await yPage.locator('.toast', { hasText: '请填写 0 ~ 100 的评分' }).waitFor()
  await yPage.locator('input[type="number"]').fill('92')
  await yPage.locator('textarea.textarea').fill('内容扎实')
  await yPage.getByRole('button', { name: '确定批阅' }).click()
  await yPage.getByText('批阅完成：通过').waitFor()
  const diaryAudit = yctx.decryptedCalls().filter((call) => call.api === 'auditDiary').pop()
  assert.ok(diaryAudit && diaryAudit.node.isAudit === 1 && diaryAudit.node.score === 92 && diaryAudit.node.reason === '内容扎实', `批阅通过应带评分与意见，实际 ${JSON.stringify(diaryAudit?.node)}`)
  // 第 4 期已无待批阅，自动回到仍待批阅的第 3 期
  await yPage.locator('.panel .card', { hasText: '张三' }).waitFor()
  assert.ok((await yPage.locator('.panel__filters select').last().locator('option:checked').textContent()).includes('第 3 期'), '批阅完当前期后应回到仍有待批阅的期次')
  await yPage.getByRole('button', { name: /全部学生/ }).click()
  await yPage.locator('.card').nth(2).waitFor()
  const allStatuses = (await yPage.locator('.panel .card .status-tag').allTextContents()).map((text) => text.trim())
  assert.deepEqual(allStatuses.sort(), ['未提交', '未提交', '待审核'].sort(), `第 3 期全部学生状态应为 待审核 + 2 个未提交，实际 ${allStatuses.join('/')}`)
  await assertNoOverflow(yPage, '窄屏日志批阅页')
  await yPage.screenshot({ path: `${screenshotDir}mobile-diary-review.png`, fullPage: true })
  await yctx.close()
  console.log('School teacher (H5) diary review view passed.')

  // ── 学生：通知收件箱（顶栏铃铛角标 → 打开即已读 → 未读页签）──
  console.log('Checking student (H5) notice inbox...')
  const nctx = await createContext({ width: 360, height: 780 })
  const nPage = await nctx.newPage()
  nPage.on('console', message => { if (message.type() === 'error') failures.push(`inbox console: ${message.text()}`) })
  nPage.on('pageerror', error => failures.push(`inbox pageerror: ${error.message}`))
  await nPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await nPage.getByPlaceholder('请输入学号').fill('20240001')
  await nPage.getByPlaceholder('请输入密码').fill('123456')
  await nPage.getByRole('button', { name: '登录', exact: true }).click()
  await nPage.waitForURL('**/#/checkin')
  await nPage.locator('.header-bell__badge').waitFor()
  assert.equal((await nPage.locator('.header-bell__badge').textContent()).trim(), '1', '张三应有 1 条未读通知')
  await nPage.getByRole('link', { name: '通知' }).click()
  await nPage.waitForURL('**/#/inbox')
  await nPage.locator('.notice').nth(1).waitFor()
  assert.equal((await nPage.locator('.sub-tabs__badge').allTextContents()).join('/'), '2/1', '收件箱页签应为 全部 2 / 未读 1')
  assert.equal(await nPage.locator('.notice--unread').count(), 1, '应有 1 条未读高亮')
  // 打开未读的「实习安全提醒」：详情弹出、标记已读、角标消失
  await nPage.locator('.notice', { hasText: '实习安全提醒' }).click()
  await nPage.locator('.dialog h2', { hasText: '实习安全提醒' }).waitFor()
  assert.equal(await nPage.locator('.header-bell__badge').count(), 0, '打开后角标应消失')
  await nPage.getByRole('button', { name: '关闭' }).click()
  assert.equal(await nPage.locator('.notice--unread').count(), 0, '打开后该条不再高亮')
  await nPage.getByRole('button', { name: /^未读/ }).click()
  await nPage.getByText('没有未读通知').waitFor()
  // 切回全部：已读那条带附件
  await nPage.getByRole('button', { name: /^全部/ }).click()
  await nPage.locator('.notice', { hasText: '第四期实习日志' }).click()
  await nPage.locator('.dialog a[href*="minio/download"]').waitFor()
  assert.ok((await nPage.locator('.dialog .file-list').textContent()).includes('日志提交要求.pdf'), '通知详情应列出附件')
  await nPage.getByRole('button', { name: '关闭' }).click()
  assert.deepEqual(nctx.noticeState().noticeCalls.filter((call) => call.api === 'markRead'), [{ api: 'markRead', ids: [8002] }], '打开未读通知应只对它调用 mark-read')
  await assertNoOverflow(nPage, '窄屏通知收件箱')
  await nPage.screenshot({ path: `${screenshotDir}mobile-notice-inbox.png`, fullPage: true })
  await nctx.close()
  console.log('Student (H5) notice inbox passed.')

  // ── 辅导员：发通知（校验 → 指定学生 + 附件 → 删除）──
  console.log('Checking counselor (H5) notice publish...')
  const pctx = await createContext({ width: 360, height: 780 }, { teacher: true })
  const pPage = await pctx.newPage()
  pPage.on('console', message => { if (message.type() === 'error') failures.push(`publish console: ${message.text()}`) })
  pPage.on('pageerror', error => failures.push(`publish pageerror: ${error.message}`))
  await pPage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await pPage.getByPlaceholder('请输入学号').fill('Laoshi1')
  await pPage.getByPlaceholder('请输入密码').fill('123456')
  await pPage.getByRole('button', { name: '登录', exact: true }).click()
  await pPage.waitForURL('**/#/teacher')
  assert.equal(await pPage.locator('.header-bell').count(), 0, '老师顶栏不应显示通知铃铛')
  await pPage.getByRole('link', { name: '通知' }).click()
  await pPage.waitForURL('**/#/notice')
  await pPage.locator('.notice', { hasText: '实习安全提醒' }).waitFor()
  assert.ok((await pPage.locator('.notice', { hasText: '实习安全提醒' }).textContent()).includes('3 人接收'), '已发布列表应显示接收人数')
  await pPage.getByRole('button', { name: '发通知' }).click()
  await pPage.getByRole('button', { name: '发布通知' }).click()
  await pPage.locator('.toast', { hasText: '请输入通知标题' }).waitFor()
  await pPage.getByPlaceholder('请输入通知标题').fill('补交第二期实习日志')
  await pPage.getByPlaceholder('请输入通知内容').fill('请本周内补交第二期实习日志。')
  await pPage.getByRole('button', { name: '指定学生' }).click()
  await pPage.locator('.student').nth(3).waitFor()
  await pPage.getByRole('button', { name: '发布通知' }).click()
  await pPage.locator('.toast', { hasText: '请至少选择一名学生' }).waitFor()
  await pPage.locator('.student', { hasText: '王五' }).locator('input').check()
  await pPage.locator('input[type="file"]').setInputFiles({ name: '补交说明.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-mock') })
  await pPage.locator('.file-item', { hasText: '补交说明.pdf' }).waitFor()
  await pPage.getByRole('button', { name: '发布通知' }).click()
  await pPage.locator('.dialog h2', { hasText: '确认发布' }).waitFor()
  await pPage.getByRole('button', { name: '确定发布' }).click()
  await pPage.getByText('已发送给 1 名学生').waitFor()
  await pPage.locator('.notice', { hasText: '补交第二期实习日志' }).waitFor()
  const noticeState = pctx.noticeState()
  const publishCall = noticeState.noticeCalls.find((call) => call.api === 'publish')
  assert.ok(publishCall && publishCall.body.internshipId === 401 && publishCall.body.studentIds?.length === 1, `指定学生发布应带 internshipId 与 studentIds，实际 ${JSON.stringify(publishCall?.body)}`)
  const published = noticeState.notices.at(-1)
  assert.deepEqual(noticeState.noticeReceivers.filter((r) => r.noticeId === published.id).map((r) => r.studentId), [1003], '指定学生发布应只给王五生成收件人')
  const upload = noticeState.noticeCalls.find((call) => call.api === 'uploadNoticeFiles')
  assert.ok(upload && upload.relationIds === published.id && upload.files[0] === '补交说明.pdf', `附件应挂到新通知上，实际 ${JSON.stringify(upload)}`)
  await pPage.locator('.notice', { hasText: '补交第二期实习日志' }).getByRole('button', { name: '删除' }).click()
  await pPage.locator('.dialog h2', { hasText: '确认删除' }).waitFor()
  await pPage.getByRole('button', { name: '确定删除' }).click()
  await pPage.getByText('已删除').waitFor()
  assert.equal(await pPage.locator('.notice', { hasText: '补交第二期实习日志' }).count(), 0, '删除后列表不再显示该通知')
  await assertNoOverflow(pPage, '窄屏已发布通知页')
  await pPage.getByRole('button', { name: '发通知' }).click()
  await pPage.getByPlaceholder('请输入通知标题').waitFor()
  await assertNoOverflow(pPage, '窄屏发通知表单')
  await pPage.screenshot({ path: `${screenshotDir}mobile-notice-publish.png`, fullPage: true })
  await pctx.close()
  console.log('Counselor (H5) notice publish passed.')

  // ── 未绑定项目的老师：通知页给空状态，而非报错 ──
  const ectx = await createContext({ width: 360, height: 780 }, { teacher: 'unbound' })
  const ePage = await ectx.newPage()
  ePage.on('console', message => { if (message.type() === 'error') failures.push(`unbound notice console: ${message.text()}`) })
  await ePage.goto(`${baseUrl}/#/login`, { waitUntil: 'networkidle' })
  await ePage.getByPlaceholder('请输入学号').fill('Laoshi3')
  await ePage.getByPlaceholder('请输入密码').fill('123456')
  await ePage.getByRole('button', { name: '登录', exact: true }).click()
  await ePage.waitForURL('**/#/teacher')
  await ePage.getByRole('link', { name: '通知' }).click()
  await ePage.waitForURL('**/#/notice')
  await ePage.getByText('暂无可发通知的实习项目').waitFor()
  assert.equal(await ePage.getByRole('button', { name: '发布通知' }).count(), 0, '无项目时不应出现发布按钮')
  await ectx.close()
  console.log('Unbound teacher (H5) notice page passed.')

  console.log('Checking CAS seamless login and error fallback...')
  const casContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN'
  })
  casContext.setDefaultTimeout(10000)
  let casAuthed = false
  let redirectedToCasEntry = false
  await casContext.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/sign/casLogin') {
      redirectedToCasEntry = url.searchParams.get('target') === 'h5'
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Mock CAS</body></html>' })
      return
    }
    if (url.pathname === '/api/sign/info') {
      if (!casAuthed) {
        await route.fulfill({ status: 401, json: { code: 401, msg: '未登录' } })
        return
      }
      await route.fulfill({
        status: 200,
        json: {
          status: 200,
          message: 'success',
          data: { userInfo: { id: 1002, account: '20240002', name: '李四', jobId: 1, jobName: '同学' }, roles: [8], menuList: [] }
        }
      })
      return
    }
    if (url.pathname.startsWith('/api/')) {
      await route.fulfill({ status: 200, json: { status: 200, message: 'success', data: [] } })
      return
    }
    await route.continue()
  })

  const casPage = await casContext.newPage()
  casPage.on('console', message => {
    const text = message.text()
    if (message.type() === 'error' && !text.includes('401 (Unauthorized)')) {
      failures.push(`cas console: ${text}`)
    }
  })
  casPage.on('pageerror', error => failures.push(`cas pageerror: ${error.message}`))

  // 1) 未登录进入打卡页应自动跳转统一认证入口 /api/sign/casLogin?target=h5
  await casPage.goto(`${baseUrl}/#/checkin`, { waitUntil: 'networkidle' })
  assert.equal(redirectedToCasEntry, true, '未登录进入 H5 应自动重定向到 /api/sign/casLogin?target=h5')

  // 2) CAS 失败带 ssoError 返回登录页应停留并提示，不发生死循环
  await casPage.goto(`${baseUrl}/?ssoError=${encodeURIComponent('该学工号尚未开通本系统账号')}#/login`, { waitUntil: 'networkidle' })
  await casPage.getByText('该学工号尚未开通本系统账号').waitFor()
  assert.ok(casPage.url().includes('#/login'), 'ssoError 时应停留在登录页')

  // 3) CAS 成功回调 ?sso=1 应自动探测会话、写入本地缓存并直达打卡页
  casAuthed = true
  await casPage.goto(`${baseUrl}/?sso=1`, { waitUntil: 'networkidle' })
  await casPage.waitForURL('**/#/checkin')
  const storedStudent = await casPage.evaluate(() => localStorage.getItem('student'))
  assert.ok(storedStudent && storedStudent.includes('20240002'), 'CAS 登录后应同步写入 localStorage.student')
  await casContext.close()

  assert.deepEqual(failures, [], failures.join('\n'))
  console.log('UI verification passed: login, check-in (photo optional / on-campus sign-out / off-campus sign-in only), upload, apply (post / topic / self-declaration), leave (student / audit), diary (student / review), notice (inbox / publish), profile, logout, CAS SSO, desktop and mobile layouts.')
} finally {
  await browser.close()
}
