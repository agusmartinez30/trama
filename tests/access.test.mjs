import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import { fetchNodeRequestHandler } from 'node-mock-http'
import { Prisma } from '@prisma/client'

process.env.SESSION_SECRET = 'mock-secret'.repeat(4)
process.env.ADMIN_PASSWORD = 'test-only'
const sample = {
  id: 'one',
  name: 'Ejemplo',
  clientEmail: 'admin@example.com',
  milestones: [
    {
      id: 'm1',
      title: 'Hito',
      kind: 'CUSTOM',
      date: '2026-12-01',
      version: '',
      notes: '',
      mailStatus: 'SENT',
      recipient: 'private@example.com',
    },
  ],
  favorite: true,
  token: null,
  feedback: [],
  resources: [],
  movements: [],
  financesVisible: false,
}
globalThis.db = {
  project: {
    findUnique: async ({ where }) => (where.token === sample.token ? sample : null),
    update: async ({ where, data }) => {
      if (where.id !== sample.id && (!sample.token || where.token !== sample.token)) {
        throw new Prisma.PrismaClientKnownRequestError('Missing', { code: 'P2025', clientVersion: '6' })
      }
      if (data.feedback) sample.feedback.push(data.feedback.create)
      else Object.assign(sample, data)
      return sample
    },
  },
}
const api = await createJiti(import.meta.url).import('../server/api/[...path].ts', { default: true })
const { summary, projectProgress } = await createJiti(import.meta.url).import('../shared/model.ts')

test('El avance sin etapas cuenta todas las tareas y con una sola excluye el backlog', () => {
  const project = { tasks: [], sprints: [] }
  assert.equal(projectProgress(project).backlog.percent, 0)
  project.tasks.push({ sprintId: null, status: 'DONE' }, { sprintId: null, status: 'TODO' })
  assert.equal(projectProgress(project).backlog.percent, 50)
  project.sprints.push({ id: 'a', state: 'ACTIVE' })
  assert.equal(projectProgress(project).current.percent, 0)
  project.tasks[0].sprintId = 'a'
  const progress = projectProgress(project)
  assert.equal(progress.current.percent, 100)
  assert.equal(progress.overall, null)
})

test('El total promedia las etapas sin redondeos intermedios, incluso si tienen distinto tamaño', () => {
  const project = {
    sprints: [
      { id: 'b', state: 'PLANNED' },
      { id: 'a', state: 'ACTIVE' },
    ],
    tasks: [
      { sprintId: 'a', status: 'DONE' },
      { sprintId: 'a', status: 'DOING' },
      { sprintId: 'a', status: 'TODO' },
      { sprintId: 'b', status: 'TODO' },
      { sprintId: null, status: 'DONE' },
    ],
  }
  assert.equal(projectProgress(project).current.percent, 33)
  assert.equal(projectProgress(project).overall, 17)
  project.tasks = []
  project.sprints[1].state = 'DONE'
  assert.equal(projectProgress(project).current, undefined)
  assert.equal(projectProgress(project).overall, 50)
  project.sprints[0].state = 'DONE'
  assert.equal(projectProgress(project).overall, 100)
})
test('Los saldos separan monedas y contemplan anticipos, centavos y gastos', () => {
  const entries = [
    { kind: 'BUDGET', currency: 'ARS', amount: '1000.01', approved: true },
    { kind: 'BUDGET', currency: 'ARS', amount: '2000', approved: false },
    { kind: 'PAYMENT', currency: 'ARS', amount: '200.02' },
    { kind: 'PAYMENT', currency: 'ARS', amount: '700.1' },
    { kind: 'EXPENSE', currency: 'ARS', amount: '50.1' },
    { kind: 'PAYMENT', currency: 'USD', amount: '30.99' },
  ]
  assert.deepEqual(summary(entries, 'ARS'), {
    budget: 100001n,
    payments: 90012n,
    expenses: 5010n,
    pending: 9989n,
    net: 85002n,
  })
  assert.equal(summary(entries, 'USD').pending, -3099n)
})
const app = createApp()
app.use((event) => {
  event.context.params = { path: event.path.slice(1) }
  return api(event)
})
const call = (path, method = 'GET', body, cookie = '') =>
  fetchNodeRequestHandler(toNodeListener(app), 'http://localhost/' + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-trama': '1', cookie },
    body: JSON.stringify(body),
  })
test('El panel y sus escrituras requieren autenticación', async () => {
  assert.equal((await call('projects')).status, 401)
  assert.equal((await call('projects/one', 'DELETE')).status, 401)
  assert.equal((await call('session', 'POST', { password: 'otra' })).status, 401)
  assert.equal((await call('projects', 'GET', undefined, 'trama=9999999999999.falso')).status, 401)
})
test('Un enlace permite enviar aportes hasta su revocación y bloquea la edición general', async () => {
  const login = await call('session', 'POST', { password: process.env.ADMIN_PASSWORD })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const share = async () =>
    (await (await call('projects/one/link', 'POST', undefined, cookie)).json()).token
  const path = 'shared/' + (await share())
  const data = await (await call(path)).json()
  assert.equal(data.name, 'Ejemplo')
  assert.equal(data.favorite, undefined)
  assert.equal(data.clientEmail, undefined)
  assert.equal(data.mailReady, undefined)
  assert.equal(data.milestones[0].title, 'Hito')
  assert.equal(data.milestones[0].mailStatus, undefined)
  assert.equal(data.milestones[0].recipient, undefined)
  assert.equal((await call(path + '/milestones', 'POST', {})).status, 404)
  assert.equal((await call(path + '/milestones/m1', 'POST', {})).status, 404)
  assert.equal(data.token, undefined)
  assert.equal((await call(path, 'PATCH', { name: 'Cambio' })).status, 404)
  assert.equal((await call(path + '/tasks', 'POST', {})).status, 404)
  const message = { author: 'Alguien', body: 'Mensaje', type: 'NOTE' }
  assert.equal((await call(path + '/feedback', 'POST', { ...message, resolved: true })).status, 400)
  assert.equal((await call(path + '/feedback', 'POST', message)).status, 200)
  assert.equal((await call(path + '/feedback', 'POST', { ...message, type: 'BUG' })).status, 200)
  assert.equal(sample.feedback.length, 2)
  const newer = 'shared/' + (await share())
  assert.notEqual(newer, path)
  assert.equal((await call(path)).status, 404)
  assert.equal((await call(path + '/feedback', 'POST', message)).status, 404)
  assert.equal((await call(newer)).status, 200)
  assert.equal((await call('projects/one/link', 'DELETE', undefined, cookie)).status, 200)
  assert.equal((await call(newer)).status, 404)
  assert.equal((await call(newer + '/feedback', 'POST', message)).status, 404)
})
