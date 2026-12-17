import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
process.loadEnvFile()
mkdirSync('.test', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => console.log(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 200))
  })
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:3210')
  await page.getByLabel('Contraseña').fill(process.env.ADMIN_PASSWORD)
  await page.getByText('Ingresar', { exact: true }).click()
  await page.locator('h1').filter({ hasText: 'Proyectos' }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 })
    await page.screenshot({ path: '.test/home' + width + '.png' })
  }
  await page.getByText('Nuevo proyecto').click()
  await page.getByLabel('Nombre del proyecto').waitFor()
  await page.waitForTimeout(350)
  await page.screenshot({ path: '.test/modal.png' })
} finally {
  await browser.close()
}
