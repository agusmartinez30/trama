// Integration test against an isolated build, a fresh disposable Postgres and two browser sessions.
import { chromium } from 'playwright-core'
import { captureMail } from './smtp.mjs'
import EmbeddedPostgres from 'embedded-postgres'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { mkdirSync, mkdtempSync } from 'node:fs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const base = 'http://127.0.0.1:33219'
const testDir = resolve('.test')
mkdirSync(testDir, { recursive: true })
const databaseDir = mkdtempSync(resolve(testDir, 'isolated-'))
if (dirname(databaseDir) !== testDir) throw Error('Ruta de prueba inesperada')
const random = () => randomBytes(24).toString('hex')
const pgPassword = random()
const pg = new EmbeddedPostgres({
  databaseDir,
  port: 55439,
  user: 'trama_test',
  password: pgPassword,
  authMethod: 'scram-sha-256',
  persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-h', '127.0.0.1'],
  onLog: () => {},
})
const smtp = await captureMail()
const env = {
  ...process.env,
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: smtp.port,
  SMTP_FROM: 'trama@example.com',
  SMTP_USER: '',
  SMTP_PASS: '',
  ADMIN_PASSWORD: random(),
  SESSION_SECRET: random(),
  DATABASE_URL: 'postgresql://trama_test:' + pgPassword + '@127.0.0.1:55439/postgres',
  HOST: '127.0.0.1',
  PORT: '33219',
}
let browser, server, screen
const errors = []
try {
  await pg.initialise()
  await pg.start()
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env })
  server = spawn(process.execPath, ['.output/server/index.mjs'], {
    env,
    stdio: 'inherit',
    windowsHide: true,
  })
  for (let n = 0; n < 40; n++) {
    if (server.exitCode !== null) throw Error('Servidor de prueba detenido')
    if (await fetch(base).catch(() => null)) break
    await delay(250)
  }
  const session = await fetch(base + '/api/session', {
    method: 'POST',
    body: JSON.stringify({ password: env.ADMIN_PASSWORD }),
    headers: { 'content-type': 'application/json', 'x-trama': '1' },
  })
  assert.equal(session.status, 200)
  const cookie = session.headers.get('set-cookie').split(';')[0]
  const call = async (path, method = 'GET', body, guest = false, status = 200) => {
    const multipart = body instanceof FormData
    const resp = await fetch(base + '/api/' + path, {
      method,
      body: multipart ? body : JSON.stringify(body),
      headers: {
        'x-trama': '1',
        ...(guest ? {} : { cookie }),
        ...(multipart ? {} : { 'content-type': 'application/json' }),
      },
    })
    assert.equal(
      resp.status,
      status,
      method + ' ' + path.split('/').at(-1) + ' expected ' + status + ' received ' + resp.status,
    )
    return resp
  }
  const create = async (name) =>
    (
      await (
        await call('projects', 'POST', {
          name,
          client: 'Orbit Studio',
          description: '',
          deadline: null,
          status: 'ACTIVE',
          cover: 0,
        })
      ).json()
    ).id
  const id = await create('Plataforma SaaS')
  const project = 'projects/' + id
  const share = async (p) => 'shared/' + (await (await call(p + '/link', 'POST')).json()).token
  const link = await share(project)
  const other = await share('projects/' + (await create('Otro proyecto')))
  const getShared = async () => (await call(link, 'GET', undefined, true)).json()
  const getProject = async () => (await (await call('projects')).json()).find((p) => p.id === id)
  const upload = (fields, name = 'prueba.txt') => {
    const form = new FormData()
    form.append('fields', JSON.stringify(fields))
    form.append('files', new Blob(['contenido de prueba']), name)
    return form
  }
  const note = { author: 'Ana', body: 'Se corta el texto', type: 'BUG' }
  await call(link + '/feedback', 'POST', upload(note, 'fake.png'), true, 400)
  await call(link + '/feedback', 'POST', upload(note, 'captura número 1.log'), true)
  const file = (await getShared()).feedback[0].files[0]
  assert.equal(file.filename, 'captura número 1.log')
  assert.equal(file.data, undefined)
  assert.equal(
    await (await call(link + '/files/' + file.id, 'GET', undefined, true)).text(),
    'contenido de prueba',
  )
  await call(other + '/files/' + file.id, 'GET', undefined, true, 404)
  await call(project + '/feedback', 'POST', upload({ ...note, type: 'NOTE' }))
  console.log('OK: archivos privados por proyecto, nombre UTF-8, validación y descargas')
  const resource = {
    title: 'Pruebas de QA',
    kind: 'ACCOUNT',
    username: 'demo@ejemplo.com',
    password: 'solo-prueba',
    notes: 'Perfil del cliente',
    visible: false,
    url: 'https://example.com',
  }
  await call(project + '/resources', 'POST', { ...resource, url: 'javascript:alert(1)' }, false, 400)
  await call(project + '/resources', 'POST', resource)
  const account = (await getProject()).resources[0]
  assert.ok(account.hasSecret)
  assert.equal(account.secret, undefined)
  assert.equal((await getShared()).resources.length, 0)
  await call(link + '/secrets/' + account.id, 'GET', undefined, true, 404)
  await call(project + '/resources/' + account.id, 'PATCH', {
    ...resource,
    visible: true,
    password: undefined,
  })
  assert.equal(
    (await (await call(link + '/secrets/' + account.id, 'GET', undefined, true)).json()).password,
    'solo-prueba',
  )
  await call(other + '/secrets/' + account.id, 'GET', undefined, true, 404)
  await call(project + '/resources', 'POST', {
    ...resource,
    title: 'Sitio de pruebas',
    kind: 'WEB',
    visible: true,
    password: undefined,
    username: '',
    notes: '',
  })
  console.log('OK: credenciales protegidas y visibilidad individual')
  const movement = {
    concept: 'Desarrollo inicial',
    kind: 'BUDGET',
    currency: 'USD',
    date: '2026-12-17',
    amount: '2400.50',
    approved: true,
    notes: '',
  }
  for (const [kind, concept, amount] of [
    ['BUDGET', 'Desarrollo inicial', '2400.50'],
    ['EXPENSE', 'Hosting', '100'],
    ['PAYMENT', 'Anticipo', '850.25'],
  ]) {
    await call(project + '/movements', 'POST', upload({ ...movement, kind, concept, amount }))
  }
  const admin = await getProject()
  const budget = admin.movements.find((m) => m.kind === 'BUDGET')
  const expense = admin.movements.find((m) => m.kind === 'EXPENSE')
  const payment = admin.movements.find((m) => m.kind === 'PAYMENT')
  const approve = { author: 'Juan', decision: 'APPROVE', revision: 1 }
  const decision = (item, scope = link) => scope + '/decisions/' + item.id
  await call(decision(budget), 'POST', approve, true, 404)
  assert.equal((await getShared()).movements.length, 0)
  await call(link + '/files/' + budget.files[0].id, 'GET', undefined, true, 404)
  await call(project, 'PATCH', { financesVisible: true })
  assert.equal((await getShared()).movements.length, 2)
  await call(decision(expense), 'POST', approve, true, 404)
  await call(decision(payment), 'POST', approve, true, 404)
  await call(decision(budget), 'POST', approve, true, 409)
  const openBudget = { ...movement, amount: '200', approved: false, concept: 'Módulo móvil' }
  await call(project + '/movements', 'POST', openBudget)
  await call(project + '/movements', 'POST', {
    ...openBudget,
    concept: 'Diseño adicional',
    amount: '300',
  })
  const pending = (await getShared()).movements.filter((m) => !m.approved)
  const mobile = pending.find((m) => m.concept === 'Módulo móvil')
  const design = pending.find((m) => m.concept === 'Diseño adicional')
  await call(decision(mobile, other), 'POST', approve, true, 404)
  await call(decision(mobile), 'POST', { ...approve, amount: '10' }, true, 400)
  await call(project + '/movements/' + mobile.id, 'PATCH', { ...openBudget, amount: '250' })
  await call(decision(mobile), 'POST', approve, true, 409)
  await call(project, 'PATCH', { financesVisible: false })
  await call(decision(design), 'POST', approve, true, 404)
  await call(project, 'PATCH', { financesVisible: true })
  await call(link + '/files/' + expense.files[0].id, 'GET', undefined, true, 404)
  await call(link + '/files/' + budget.files[0].id, 'GET', undefined, true)
  await call(project + '/movements/' + budget.id, 'PATCH', {
    ...movement,
    removeFiles: [budget.files[0].id],
  })
  await call(link + '/files/' + budget.files[0].id, 'GET', undefined, true, 404)
  console.log('OK: presupuestos, pagos y gastos internos')
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const adminContext = await browser.newContext({ viewport: { width: 1366, height: 920 } })
  const page = (screen = await adminContext.newPage())
  page.setDefaultTimeout(6500)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/proyecto/' + id)
  await page.getByLabel('Contraseña').fill(env.ADMIN_PASSWORD)
  await page.getByText('Ingresar', { exact: true }).click()
  await page.getByText('Hitos', { exact: true }).click()
  await page.getByRole('button', { name: 'Registrar hito' }).click()
  await page.getByLabel('Tipo de hito').selectOption('IOS')
  await page.getByLabel('Versión (opcional)').fill('1.2.0')
  await page.getByLabel('Detalle para el cliente').fill('Ya podemos coordinar la publicación.')
  await page.getByLabel('Correo del cliente').fill('cliente@example.com')
  await page.getByRole('button', { name: 'Guardar y enviar' }).click()
  await page.getByText(/Correo enviado/).waitFor()
  const saved = await getProject()
  assert.equal(saved.clientEmail, 'cliente@example.com')
  const ios = saved.milestones[0]
  assert.equal(ios.mailStatus, 'SENT')
  assert.ok(ios.sentAt)
  assert.equal(smtp.messages.length, 1)
  assert.match(smtp.messages[0].recipient, /cliente@example.com/)
  assert.match(smtp.messages[0].source, /1\.2\.0/)
  assert.ok(!smtp.messages[0].source.includes(link.split('/')[1]))
  const endpoint = project + '/milestones'
  const again = {
    kind: 'IOS',
    version: ios.version,
    date: ios.date,
    clientEmail: saved.clientEmail,
    notify: true,
  }
  await call(endpoint, 'POST', again, false, 409)
  await call(endpoint + '/' + ios.id, 'POST', { clientEmail: saved.clientEmail }, false, 409)
  await call(link + '/milestones', 'POST', again, true, 404)
  await call(link + '/milestones/' + ios.id, 'POST', { clientEmail: saved.clientEmail }, true, 404)
  assert.equal(smtp.messages.length, 1)
  await call(endpoint, 'POST', { ...again, kind: 'ANDROID', clientEmail: 'reject@example.com' })
  const android = (await getProject()).milestones.find((m) => m.kind === 'ANDROID')
  assert.equal(android.mailStatus, 'FAILED')
  await call(endpoint + '/' + android.id, 'POST', { clientEmail: saved.clientEmail })
  assert.equal(smtp.messages.length, 2)
  await call(endpoint, 'POST', { ...again, kind: 'CUSTOM', title: 'Entrega inicial', notify: false })
  assert.equal(smtp.messages.length, 2)
  const milestoneProject = await getShared()
  assert.equal(milestoneProject.milestones.length, 3)
  assert.equal(milestoneProject.clientEmail, undefined)
  assert.equal(milestoneProject.milestones[0].recipient, undefined)
  assert.ok(!JSON.stringify(milestoneProject).includes(saved.clientEmail))
  await page.reload()
  await page.getByText('Hitos', { exact: true }).click()
  await page.getByText('App aprobada en Android', { exact: true }).waitFor()
  await page.screenshot({ path: '.test/milestones.png', fullPage: true })
  console.log(
    'OK: captura SMTP local, historial, privacidad, reintento, duplicados y registro sin envío.',
  )
  await page.getByText('Finanzas', { exact: true }).click()
  await page.getByText('USD 1.550,25', { exact: true }).waitFor()
  await page.screenshot({ path: '.test/finance.png', fullPage: true })
  await page.getByText('Registrar pago', { exact: true }).click()
  await page.getByLabel('Concepto').fill('Segundo pago')
  await page.getByLabel('Importe').fill('150,25')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await page.getByText('Segundo pago', { exact: true }).waitFor()
  await page.getByText('Enlaces y accesos', { exact: true }).click()
  await page.getByText('Pruebas de QA', { exact: true }).waitFor()
  await page.screenshot({ path: '.test/resources.png', fullPage: true })
  const guest = (screen = await browser.newPage({ viewport: { width: 390, height: 844 } }))
  guest.on('pageerror', (e) => errors.push(e.message))
  guest.setDefaultTimeout(6500)
  await guest.goto(base + '/c/' + link.split('/')[1])
  await guest.getByText('Hitos', { exact: true }).click()
  await guest.getByText('App aprobada en iOS', { exact: true }).waitFor()
  assert.equal(await guest.getByText('Registrar hito', { exact: true }).count(), 0)
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 390)
  await guest.screenshot({ path: '.test/guest-milestones.png', fullPage: true })
  await guest.getByText('Finanzas', { exact: true }).click()
  await guest
    .getByText('USD 1.400,00', { exact: true })
    .or(guest.getByText('USD 1.400', { exact: true }))
    .waitFor()
  assert.equal(await guest.getByText('Hosting', { exact: true }).count(), 0)
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 390)
  await guest.screenshot({ path: '.test/guest.png', fullPage: true })
  await guest
    .locator('.entry-row')
    .filter({ hasText: 'Módulo móvil' })
    .getByText('Aprobar', { exact: true })
    .click()
  await guest.getByLabel('Tu nombre').fill('Juan Pérez')
  await guest.getByRole('button', { name: 'Confirmar aprobación' }).click()
  await guest.getByText('USD 1.650', { exact: true }).waitFor()
  await guest
    .locator('.entry-row')
    .filter({ hasText: 'Diseño adicional' })
    .getByText('Rechazar', { exact: true })
    .click()
  await guest.getByLabel('Tu nombre').fill('Juan Pérez')
  await guest.getByLabel('Comentario (opcional)').fill('Lo dejamos para la segunda etapa.')
  await guest.getByRole('button', { name: 'Confirmar rechazo' }).click()
  await guest.getByText('Rechazado', { exact: true }).waitFor()
  assert.equal(await guest.getByText('USD 1.650', { exact: true }).count(), 1)
  const reviewed = (await getProject()).movements.find((m) => m.id === design.id)
  assert.equal(reviewed.approved, false)
  assert.ok(reviewed.decidedAt)
  assert.equal(reviewed.decidedBy, 'Juan Pérez')
  assert.equal(reviewed.decisionNote, 'Lo dejamos para la segunda etapa.')
  await call(decision(design), 'POST', approve, true, 409)
  await call(project + '/movements/' + design.id, 'PATCH', openBudget, false, 409)
  await guest.screenshot({ path: '.test/decisions.png', fullPage: true })
  console.log(
    'OK: se registran ambas decisiones y se rechazan cambios, versiones desactualizadas y respuestas duplicadas.',
  )
  await guest.getByText('Enlaces y accesos', { exact: true }).click()
  await guest.getByTitle('Mostrar contraseña').click()
  await guest.getByText(resource.password, { exact: true }).waitFor()
  await guest.getByRole('button', { name: /Notas y bugs/ }).click()
  await guest.getByRole('button', { name: 'Reportar bug' }).click()
  await guest.getByLabel('Tu nombre').fill('Juan')
  await guest.locator('textarea').fill('Prueba de captura')
  await guest.locator('input[type=file]').setInputFiles('public/cover-0.png')
  await guest.getByRole('button', { name: 'Enviar' }).click()
  await guest.getByText('Prueba de captura', { exact: true }).waitFor()
  await guest.getByText('cover-0.png', { exact: true }).waitFor()
  const row = guest.locator('.row').filter({ hasText: 'Prueba de captura' })
  await row.getByText('Convertir en tarea', { exact: true }).click()
  await row.getByText('Crear tarea', { exact: true }).click()
  await row.getByText('Tarea vinculada', { exact: false }).first().waitFor()
  const updated = await getProject()
  const bug = updated.feedback.find((f) => f.body === 'Prueba de captura')
  const plain = updated.feedback.find((f) => f.type === 'NOTE')
  const earlier = updated.feedback.find((f) => f.type === 'BUG' && f.id !== bug.id)
  const task = updated.tasks.find((t) => t.feedbackId === bug.id)
  assert.equal(task.title, bug.body)
  assert.equal(task.status, 'TODO')
  assert.equal(task.assignee, '')
  assert.equal(task.id, bug.task.id)
  await call(link + '/bug-tasks/' + bug.id, 'POST', undefined, true, 409)
  await call(link + '/bug-tasks/' + plain.id, 'POST', undefined, true, 404)
  await call(other + '/bug-tasks/' + earlier.id, 'POST', undefined, true, 404)
  assert.equal((await getProject()).tasks.length, 1)
  await guest.getByRole('button', { name: /^Tareas/ }).click()
  await guest.getByText('Bug reportado por Juan').click()
  await guest.getByText('cover-0.png', { exact: true }).waitFor()
  await guest.screenshot({ path: '.test/bug-task.png', fullPage: true })
  await call(project + '/tasks/' + task.id, 'PATCH', { status: 'DONE' })
  assert.equal((await getShared()).feedback.find((f) => f.id === bug.id).resolved, true)
  await call(project + '/feedback/' + bug.id, 'PATCH', { resolved: false })
  assert.equal((await getShared()).tasks[0].status, 'TODO')
  await call(project + '/feedback/' + earlier.id, 'PATCH', { resolved: true })
  await call(link + '/bug-tasks/' + earlier.id, 'POST', undefined, true, 409)
  await call(project + '/feedback/' + earlier.id, 'PATCH', { resolved: false })
  await call(project + '/bug-tasks/' + earlier.id, 'POST')
  assert.equal((await getShared()).tasks.length, 2)
  console.log(
    'OK: conversión única, tareas con adjuntos, estados vinculados y aislamiento entre proyectos.',
  )
  screen = page
  await page.reload()
  await page.getByRole('button', { name: 'Nueva etapa' }).click()
  await page.getByLabel('Nombre de la etapa').fill('Sprint 1 · Diseño')
  await page.getByLabel('Objetivo').fill('Validar las pantallas principales con el cliente.')
  await page.getByLabel('Inicio', { exact: true }).fill('2026-12-15')
  await page.getByLabel('Cierre', { exact: true }).fill('2026-12-30')
  await page.getByRole('button', { name: 'Crear etapa' }).click()
  const first = page.locator('.sprint').filter({ hasText: 'Sprint 1 · Diseño' })
  await first.getByRole('button', { name: 'Iniciar' }).click()
  await first.getByRole('button', { name: 'Finalizar' }).waitFor()
  await first.getByRole('button', { name: /Agregar tarea a Sprint/ }).click()
  await page.getByLabel('Tarea', { exact: true }).fill('Preparar prototipo')
  await page.getByLabel('Responsable').fill('Sol')
  await page.getByRole('button', { name: 'Crear tarea' }).click()
  await first.getByText('Preparar prototipo', { exact: true }).waitFor()
  const backlog = page.locator('.sprint').filter({ hasText: 'Backlog' })
  await backlog
    .locator('.planning-row')
    .filter({ hasText: 'Prueba de captura' })
    .locator('.grip')
    .dragTo(first.locator('.sprint-top'))
  await first.getByRole('button', { name: 'Prueba de captura', exact: true }).waitFor()
  await first
    .locator('.planning-row')
    .filter({ hasText: 'Prueba de captura' })
    .getByRole('button', { name: 'Completar tarea' })
    .click()
  await first.getByText('1 de 2 hechas').waitFor()
  const checkProgress = async (container, values) => {
    const bars = container.getByRole('progressbar')
    assert.deepEqual(
      await bars.evaluateAll((nodes) =>
        nodes.map((bar) => [bar.getAttribute('aria-label'), bar.getAttribute('aria-valuenow')]),
      ),
      values,
    )
    for (const [, value] of values)
      await container
        .getByText(value + '%', { exact: true })
        .first()
        .waitFor()
  }
  const detail = page.locator('.detail .progress')
  await checkProgress(detail, [['Etapa actual', '50']])
  const sprint = (await getProject()).sprints[0]
  const secondData = { name: 'Sprint 2 · Desarrollo', goal: '', startDate: null, endDate: null }
  const second = await (await call(project + '/sprints', 'POST', secondData)).json()
  await call(project + '/sprints/' + second.id, 'PATCH', { action: 'start' }, false, 409)
  await call(
    project + '/sprints',
    'POST',
    { ...secondData, startDate: '2027-03-01', endDate: '2027-01-01' },
    false,
    400,
  )
  await call(link + '/sprints/' + second.id, 'PATCH', { action: 'start' }, true, 404)
  const foreign = 'projects/' + (await (await call(other, 'GET', undefined, true)).json()).id
  const elsewhere = await (await call(foreign + '/sprints', 'POST', secondData)).json()
  await call(project + '/tasks/' + task.id, 'PATCH', { sprintId: elsewhere.id }, false, 404)
  await call(foreign + '/sprints/' + sprint.id, 'DELETE', undefined, false, 404)
  await page.reload()
  await page.getByText(secondData.name, { exact: true }).waitFor()
  await backlog.getByRole('button', { name: 'Editar tarea' }).click()
  await page.getByRole('dialog').getByLabel('Etapa').selectOption({ label: secondData.name })
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page
    .locator('.sprint')
    .filter({ hasText: secondData.name })
    .getByRole('button', { name: 'Se corta el texto', exact: true })
    .waitFor()
  const expectedProgress = [
    ['Etapa actual', '50'],
    ['Total de etapas', '25'],
  ]
  await checkProgress(detail, expectedProgress)
  await page.screenshot({ path: '.test/sprints.png', fullPage: true })
  const dashboard = await adminContext.newPage()
  dashboard.setDefaultTimeout(6500)
  await dashboard.goto(base)
  const card = dashboard.locator('.project-card').filter({ hasText: 'Plataforma SaaS' })
  await card.waitFor()
  await checkProgress(card, expectedProgress)
  await dashboard.screenshot({ path: '.test/progress-cards.png' })
  await dashboard.getByRole('button', { name: 'Vista de lista' }).click()
  await dashboard.locator('.listing').waitFor()
  await checkProgress(card, expectedProgress)
  await dashboard.setViewportSize({ width: 390, height: 844 })
  await checkProgress(card, expectedProgress)
  await dashboard.screenshot({ path: '.test/progress-list.png' })
  await dashboard.close()
  await guest.reload()
  await guest.getByText('Sprint 1 · Diseño', { exact: true }).waitFor()
  await checkProgress(guest.locator('.detail .progress'), expectedProgress)
  assert.equal(await guest.getByText('Nueva etapa', { exact: true }).count(), 0)
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 390)
  await guest.screenshot({ path: '.test/sprints-mobile.png', fullPage: true })
  await first.getByRole('button', { name: 'Finalizar' }).click()
  await page.getByRole('button', { name: 'Finalizar etapa' }).click()
  await backlog.getByText('Preparar prototipo', { exact: true }).waitFor()
  await checkProgress(detail, [['Total de etapas', '50']])
  assert.equal((await getProject()).tasks.find((t) => t.id === task.id).sprintId, sprint.id)
  await call(project + '/feedback/' + bug.id, 'PATCH', { resolved: false })
  assert.equal((await getProject()).tasks.find((t) => t.id === task.id).sprintId, null)
  await call(project + '/sprints/' + second.id, 'PATCH', { action: 'up' })
  assert.equal((await getProject()).sprints[0].id, second.id)
  await call(project + '/sprints/' + second.id, 'DELETE')
  assert.ok((await getProject()).tasks.every((t) => !t.sprintId))
  assert.equal((await getProject()).tasks.length, 3)
  console.log('OK: etapas, arrastre, edición, avance, cierre, reordenamiento y conservación de tareas.')
  await page.getByText('Cuentas', { exact: true }).click()
  await page.getByRole('button', { name: 'Nueva cuenta' }).click()
  await page.getByLabel('Servicio', { exact: true }).fill('Apple Developer')
  await page.getByLabel('Usuario o correo').fill('ejemplo@cliente.test')
  await page.getByLabel('Titular o responsable').fill('Equipo de producto')
  await page.getByLabel('Contraseña (opcional)').fill('secreto-ficticio')
  await page.getByRole('button', { name: 'Guardar cuenta' }).click()
  await page.getByText('Apple Developer', { exact: true }).waitFor()
  const accounts = project + '/accounts'
  const service = (await (await call(accounts)).json())[0]
  assert.equal(service.hasSecret, true)
  assert.equal(service.secret, undefined)
  assert.equal(service.password, undefined)
  const portalAccounts = async (scope = link) =>
    (await call(scope + '/accounts', 'GET', undefined, true)).json()
  assert.deepEqual(await portalAccounts(), [])
  await call(link + '/accounts/' + service.id, 'POST', {}, true, 404)
  await call(link + '/secrets/' + service.id, 'GET', undefined, true, 404)
  await call(accounts, 'GET', undefined, true, 401)
  await call(foreign + '/accounts/' + service.id, 'POST', {}, false, 404)
  await call(accounts, 'POST', {
    provider: 'Google',
    username: 'soporte@example.com',
    owner: 'Cliente',
    url: 'https://example.com',
    notes: 'Acceso para soporte',
  })
  await page.getByTitle('Editar cuenta').click()
  await page.getByLabel('Notas', { exact: true }).fill('Cuenta principal de publicación')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByText('Google', { exact: true }).waitFor()
  await page.screenshot({ path: '.test/accounts.png', fullPage: true })
  await page.getByTitle('Mostrar contraseña').click()
  await page.getByText('secreto-ficticio', { exact: true }).waitFor()
  await page.getByTitle('Ocultar contraseña').click()
  assert.equal(await guest.getByText('Cuentas', { exact: true }).count(), 1)
  assert.ok(!JSON.stringify(await getShared()).includes('ejemplo@cliente.test'))
  const fromPortal = {
    provider: 'Google Play Console',
    username: 'publicaciones@cliente.test',
    owner: 'Equipo de la tienda',
    url: 'https://example.com/console',
  }
  await call(link + '/accounts', 'POST', { ...fromPortal, sharedWithClient: true }, true, 400)
  await call(link + '/accounts', 'POST', { ...fromPortal, password: 'no-admitida' }, true, 400)
  await call(link + '/accounts', 'POST', { ...fromPortal, submittedByClient: false }, true, 400)
  await call(link + '/accounts/' + service.id, 'PATCH', { sharedWithClient: true }, true, 404)
  await call(link + '/accounts/' + service.id, 'DELETE', undefined, true, 404)
  await guest.getByText('Cuentas', { exact: true }).click()
  screen = guest
  await guest.getByRole('button', { name: 'Agregar cuenta' }).click()
  await guest.getByLabel('Servicio', { exact: true }).fill(fromPortal.provider)
  await guest.getByLabel('Usuario o correo').fill(fromPortal.username)
  await guest.getByLabel('Titular o responsable').fill(fromPortal.owner)
  await guest.getByLabel('Enlace de acceso').fill(fromPortal.url)
  await guest.getByLabel('Mensaje para el administrador').fill('Solo para administración')
  assert.equal(await guest.locator('input[type=password]').count(), 0)
  await guest.getByRole('button', { name: 'Enviar cuenta' }).click()
  await guest.getByText(/Cuenta enviada al administrador/).waitFor()
  assert.deepEqual(await portalAccounts(), [])
  screen = page
  await page.getByTitle('Actualizar cuentas').click()
  const submitted = page.locator('article.resource').filter({ hasText: fromPortal.username })
  await submitted.getByText('Enviada desde el portal', { exact: true }).waitFor()
  const privateAccount = page.locator('article.resource').filter({ hasText: 'Apple Developer' })
  await submitted.getByRole('button', { name: 'Compartir con el cliente' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Compartir', exact: true }).click()
  await submitted.getByText('Compartida', { exact: true }).waitFor()
  const published = await portalAccounts()
  assert.equal(published.length, 1)
  assert.deepEqual(published[0], { ...fromPortal, id: published[0].id })
  assert.deepEqual(await portalAccounts(other), [])
  await page.screenshot({ path: '.test/accounts-admin.png', fullPage: true })
  screen = guest
  await guest.getByTitle('Actualizar cuentas').click()
  await guest.getByText(fromPortal.username, { exact: true }).waitFor()
  assert.equal(await guest.getByText('Solo para administración').count(), 0)
  assert.equal(await guest.getByTitle('Editar cuenta').count(), 0)
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 390)
  await guest.screenshot({ path: '.test/accounts-client.png', fullPage: true })
  screen = page
  await submitted.getByRole('button', { name: 'Dejar de compartir' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Dejar de compartir' }).click()
  await submitted.getByText('Privada', { exact: true }).waitFor()
  assert.deepEqual(await portalAccounts(), [])
  await privateAccount.getByRole('button', { name: 'Compartir con el cliente' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Compartir', exact: true }).click()
  await privateAccount.getByText('Compartida', { exact: true }).waitFor()
  const [apple] = await portalAccounts()
  assert.equal(apple.username, service.username)
  assert.deepEqual(Object.keys(apple).sort(), ['id', 'owner', 'provider', 'url', 'username'])
  await call(link + '/accounts/' + service.id, 'POST', {}, true, 404)
  const { provider, username, owner, url } = service
  await call(accounts + '/' + service.id, 'PATCH', { provider, username, owner, url, notes: 'Privada' })
  assert.deepEqual(await portalAccounts(), [])
  await call(
    accounts + '/' + service.id,
    'PATCH',
    { sharedWithClient: true, preview: { provider, username: 'otro@cliente.test', owner, url } },
    false,
    409,
  )
  assert.deepEqual(await portalAccounts(), [])
  await call(accounts + '/' + service.id, 'DELETE')
  assert.equal((await (await call(accounts)).json()).length, 2)
  console.log(
    'OK: alta desde el portal, privacidad por defecto, compartir, ocultar y protección de claves y notas.',
  )
  await call(project + '/link', 'DELETE')
  await call(link + '/accounts', 'GET', undefined, true, 404)
  await call(link + '/accounts', 'POST', fromPortal, true, 404)
  await call(link + '/bug-tasks/' + bug.id, 'POST', undefined, true, 404)
  await call(decision(mobile), 'POST', approve, true, 404)
  await call(link + '/files/' + file.id, 'GET', undefined, true, 404)
  await call(link + '/secrets/' + account.id, 'GET', undefined, true, 404)
  assert.deepEqual(errors, [])
  console.log('OK: escritorio y móvil, saldo, pago, credenciales y envío de captura. Enlace revocado.')
} catch (e) {
  if (screen) await screen.screenshot({ path: '.test/error.png' })
  console.log(errors)
  throw e
} finally {
  smtp.stop()
  await browser?.close()
  server?.kill()
  await pg.stop()
}
