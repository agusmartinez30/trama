import test from 'node:test'
import assert from 'node:assert/strict'

const base = process.env.BASE_URL || 'http://127.0.0.1:3210'
const request = (path, method = 'GET', body, cookie = '') =>
  fetch(base + '/api/' + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-trama': '1', cookie },
    body: JSON.stringify(body),
  })
test('Acceso privado, tareas, aportes y revocación de enlaces', async (t) => {
  assert.equal((await request('projects')).status, 401)
  const login = await request('session', 'POST', { password: process.env.ADMIN_PASSWORD })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const admin = (path, method, body) => request(path, method, body, cookie)
  const create = async (name) => {
    const res = await admin('projects', 'POST', {
      name,
      client: 'Test',
      description: '',
      deadline: null,
      status: 'ACTIVE',
      cover: 0,
    })
    assert.equal(res.status, 200)
    const { id } = await res.json()
    const path = 'projects/' + id
    t.after(async () => {
      await admin(path, 'DELETE')
    })
    return path
  }
  const a = await create('Prueba A'),
    b = await create('Prueba B')
  assert.equal((await admin(a, 'PATCH', { deadline: '2026-02-31' })).status, 400)
  assert.equal((await admin(a, 'PATCH', { deadline: '2027-02-23' })).status, 200)
  const task = await (
    await admin(a + '/tasks', 'POST', {
      title: 'Una tarea',
      assignee: 'Sol',
      deadline: null,
      status: 'TODO',
    })
  ).json()
  assert.ok(task.id)
  assert.equal((await admin(b + '/tasks/' + task.id, 'DELETE')).status, 404)
  assert.equal((await admin(a + '/tasks/' + task.id, 'PATCH', { status: 'DONE' })).status, 200)
  const link = async () => 'shared/' + (await (await admin(a + '/link', 'POST')).json()).token
  const url = await link()
  const shared = await (await request(url)).json()
  assert.equal(shared.name, 'Prueba A')
  assert.equal(shared.tasks[0].status, 'DONE')
  assert.equal(shared.token, undefined)
  assert.equal(shared.favorite, undefined)
  assert.equal((await request(a, 'DELETE')).status, 401)
  assert.equal((await request(url + '/tasks', 'POST', {})).status, 404)
  const note = { type: 'NOTE', author: 'Cliente', body: 'Texto' }
  assert.equal((await request(url + '/feedback', 'POST', { ...note, resolved: true })).status, 400)
  for (const type of ['NOTE', 'BUG'])
    assert.equal((await request(url + '/feedback', 'POST', { ...note, type })).status, 200)
  const { feedback } = await (await request(url)).json()
  assert.equal(feedback.length, 2)
  assert.equal((await admin(a + '/feedback/' + feedback[0].id, 'PATCH', { resolved: true })).status, 200)
  const next = await link()
  assert.notEqual(next, url)
  assert.equal((await request(url)).status, 404)
  assert.equal((await request(url + '/feedback', 'POST', note)).status, 404)
  assert.equal((await request(next)).status, 200)
  assert.equal((await admin(a + '/link', 'DELETE')).status, 200)
  assert.equal((await request(next)).status, 404)
})
