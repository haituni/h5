import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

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
    if (apiPath === '/sign/login') data = 'login success'
    else if (apiPath === '/sign/info') {
      data = options.teacher
        ? { userInfo: { id: 2001, account: 'Laoshi1', name: '刘老师', jobCode: 'COUNSELOR' }, roles: [{ code: 'COUNSELOR' }], menuList: [] }
        : { userInfo: { id: 1001, account: '20240001', name: '张三', jobCode: 'student' }, roles: ['student'], menuList: [] }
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
      data = { receiverCount: 1, skippedNoAccount: 0, batchCount: 1, dryRun: true, sent: false }
    } else if (apiPath.includes('ViewVerifyProcessRelStuInternshipPostMerge')) {
      const rows = [{
        relationId: 301, internshipId: 401, internshipName: '软件工程实训', internshipPostName: '前端开发',
        intTypeName: options.intTypeName, internshipPostCode: 'EXT_POST', isAudit: null
      }]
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
      data = []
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
      const body = request.postDataJSON() || {}
      const start = new Date(Date.now() - 86400000).toISOString()
      if (body.processTypeCode === 'EXTERNAL_STUDENT_SELF_DECLARATION') {
        const end = new Date(Date.now() + 7 * 86400000).toISOString()
        data = Number(body.internshipId) === 401
          ? [{ internshipId: 401, processTypeCode: 'EXTERNAL_STUDENT_SELF_DECLARATION', startTime: start, endTime: end, verifyTypeId: 1, verifyFirstRoleId: 11, verifyFirstRoleName: '指导教师' }]
          : []
      } else {
        const end = new Date(Date.now() + 86400000).toISOString()
        data = [{ startTime: start, endTime: end, verifyFirstRoleId: 11, verifyFirstRoleName: '指导教师' }]
      }
    } else if (apiPath.includes('ViewVerifyMainSignMerge')) {
      // 历史记录（昨日签退）+ 当天提交的记录
      const yesterday = {
        id: 502, relationId: 502, stuInternshipId: 301, signType: 2, isAudit: 1,
        createTime: new Date(Date.now() - 86400000).toISOString()
      }
      const todayRec = submitted
        ? [{ id: 501, relationId: 501, stuInternshipId: 301, signType: 1, isAudit: 0, createTime: new Date().toISOString() }]
        : []
      data = [yesterday, ...todayRec]
    } else if (apiPath === '/common/minio/upload') {
      uploadCount += 1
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
    } else {
      await route.fulfill({ status: 404, headers: corsHeaders, json: { status: 404, message: `未模拟接口 ${apiPath}` } })
      return
    }

    await route.fulfill({ status: 200, headers: corsHeaders, json: { status: 200, message: 'success', data } })
  })

  context.uploadCount = () => uploadCount
  return context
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
  await page.getByText('2026-12-21').waitFor()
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
  await tPage.getByText('提醒已预览（未实际发送）：目标 1 人').waitFor()
  console.log('Teacher (H5) check-in view passed.')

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
          data: { userInfo: { id: 1002, account: '20240002', name: '李四' }, roles: ['student'], menuList: [] }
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
  console.log('UI verification passed: login, check-in (photo optional / on-campus sign-out / off-campus sign-in only), upload, profile, logout, CAS SSO, desktop and mobile layouts.')
} finally {
  await browser.close()
}
