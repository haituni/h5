import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const baseUrl = 'http://localhost:5174'
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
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

async function createContext(viewport) {
  const context = await browser.newContext({
    viewport,
    locale: 'zh-CN',
    geolocation: { latitude: 31.230416, longitude: 121.473701 },
    permissions: ['geolocation']
  })
  context.setDefaultTimeout(10000)
  let submitted = false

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

    let data = null
    if (apiPath === '/sign/login') data = 'login success'
    else if (apiPath === '/sign/info') {
      data = { userInfo: { id: 1001, account: '20240001', name: '张三' }, roles: ['student'], menuList: [] }
    } else if (apiPath.includes('ViewVerifyProcessRelStuInternshipPostMerge')) {
      data = [{ relationId: 301, internshipId: 401, internshipName: '软件工程实训', internshipPostName: '前端开发' }]
    } else if (apiPath.includes('ViewRelProcessInternship')) {
      const start = new Date(Date.now() - 86400000).toISOString()
      const end = new Date(Date.now() + 86400000).toISOString()
      data = [{ startTime: start, endTime: end, verifyFirstRoleId: 11, verifyFirstRoleName: '指导教师' }]
    } else if (apiPath.includes('ViewVerifyMainSignMerge')) {
      data = submitted ? [{ id: 501, relationId: 501, stuInternshipId: 301, signType: 1, isAudit: 0, createTime: new Date().toISOString() }] : []
    } else if (apiPath === '/common/minio/upload') {
      data = 701
    } else if (apiPath === '/common/saveOneRecord' && url.searchParams.get('tblName') === 'MainSign') {
      data = { id: 501 }
    } else if (apiPath === '/main-sign/submit-audit') {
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
  const desktop = await createContext({ width: 1440, height: 1000 })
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

  await page.getByRole('button', { name: '重新定位' }).click()
  await page.getByText('定位成功').waitFor()
  await page.locator('input[type="file"]').setInputFiles({ name: 'scene.png', mimeType: 'image/png', buffer: pixelPng })
  const submitButton = page.getByRole('button', { name: '提交签到' })
  await submitButton.waitFor()
  assert.equal(await submitButton.isEnabled(), true, '定位和照片就绪后提交按钮应可用')
  await submitButton.click()
  await page.getByText('提交成功').waitFor()
  await page.getByText('待审核').waitFor()
  await page.screenshot({ path: `${screenshotDir}desktop-checkin.png`, fullPage: true })

  await page.getByRole('link', { name: '个人信息' }).click()
  await page.getByRole('heading', { name: '个人信息' }).waitFor()
  await page.screenshot({ path: `${screenshotDir}desktop-profile.png`, fullPage: true })
  await page.getByRole('button', { name: '退出登录' }).click()
  await page.waitForURL('**/#/login')
  await desktop.close()

  console.log('Checking mobile layout and workflow...')
  const mobile = await createContext({ width: 390, height: 844 })
  const mobilePage = await mobile.newPage()
  mobilePage.on('console', message => {
    if (message.type() === 'error') failures.push(`mobile console: ${message.text()}`)
  })
  mobilePage.on('pageerror', error => failures.push(`mobile pageerror: ${error.message}`))
  await login(mobilePage)
  await assertNoOverflow(mobilePage, '手机打卡页')
  await mobilePage.screenshot({ path: `${screenshotDir}mobile-checkin.png`, fullPage: true })
  await mobilePage.getByRole('link', { name: '个人' }).click()
  await assertNoOverflow(mobilePage, '手机个人页')
  await mobilePage.screenshot({ path: `${screenshotDir}mobile-profile.png`, fullPage: true })
  await mobile.close()

  assert.deepEqual(failures, [], failures.join('\n'))
  console.log('UI verification passed: login, check-in, upload, profile, logout, desktop and mobile layouts.')
} finally {
  await browser.close()
}
