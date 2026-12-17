import { PrismaClient, Prisma } from '@prisma/client'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import {
  createError,
  defineEventHandler,
  deleteCookie,
  getCookie,
  getHeader,
  getRequestIP,
  getRequestURL,
  getRouterParam,
  isError,
  setCookie,
  type H3Event,
} from 'h3'
import { states, stages } from '../../shared/model'
import { handleAccounts, portalAccounts } from '../lib/accounts'
import { editSprint, checkSprint, detachReopened } from '../lib/planning'
import { email } from '../lib/mail'
import { handleMilestone } from '../lib/milestones'
import {
  addFeedback,
  convertBug,
  decideBudget,
  download,
  editMovement,
  editResource,
  missing,
  parse,
  present,
  relations,
  reveal,
  text,
} from '../lib/details'

const globalDb = globalThis as typeof globalThis & { db?: PrismaClient }
const db = (globalDb.db ??= new PrismaClient())
const deadline = z.iso.date().nullable()
const project = z.strictObject({
  name: text(90),
  client: text(80),
  clientEmail: email.nullable().optional(),
  description: z.string().trim().max(2000),
  status: z.enum(Object.keys(states) as (keyof typeof states)[]),
  cover: z.int().min(0).max(5),
  deadline,
  favorite: z.boolean().optional(),
  financesVisible: z.boolean().optional(),
})
const task = z.strictObject({
  sprintId: text(50).nullable().optional(),
  title: text(180),
  assignee: z.string().trim().max(70),
  status: z.enum(Object.keys(stages) as (keyof typeof stages)[]),
  deadline,
})
const limits = new Map<string, { count: number; until: number }>()
function limit(event: H3Event, action: string, max: number) {
  const now = Date.now()
  for (const [k, v] of limits) if (v.until <= now) limits.delete(k)
  const key = action + getRequestIP(event)
  const entry = limits.get(key) ?? { count: 0, until: now + 60000 }
  limits.set(key, entry)
  if (++entry.count > max)
    throw createError({ statusCode: 429, message: 'Esperá un minuto antes de volver a intentar' })
}
function sign(data: string) {
  return createHmac('sha256', process.env.SESSION_SECRET!).update(data).digest()
}
function validSession(event: H3Event) {
  const [expiry, signature] = getCookie(event, 'trama')?.split('.') ?? []
  if (!expiry || !signature || Number(expiry) <= Date.now()) return false
  const expected = sign('session:' + expiry + ':' + process.env.ADMIN_PASSWORD)
  const actual = Buffer.from(signature, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

async function handle(event: H3Event) {
  const method = event.method
  const parts = getRouterParam(event, 'path')?.split('/') ?? []
  const [resource, id, child, item] = parts
  if (
    !process.env.ADMIN_PASSWORD ||
    !process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.length < 32
  )
    throw createError({ statusCode: 503, message: 'Falta configurar el acceso privado en .env' })
  if (method !== 'GET') {
    const origin = getHeader(event, 'origin')
    if (getHeader(event, 'x-trama') !== '1' || (origin && origin !== getRequestURL(event).origin))
      throw createError({ statusCode: 403, message: 'Solicitud denegada' })
  }
  if (resource === 'session' && parts.length === 1) {
    if (method === 'DELETE') {
      deleteCookie(event, 'trama', { path: '/' })
      return { ok: true }
    }
    if (method === 'POST') {
      limit(event, 'login', 10)
      const { password } = await parse(event, z.strictObject({ password: z.string().max(512) }))
      if (!timingSafeEqual(sign('password:' + password), sign('password:' + process.env.ADMIN_PASSWORD)))
        throw createError({ statusCode: 401, message: 'Contraseña incorrecta' })
      const maxAge = 7 * 86400
      const expiry = Date.now() + maxAge * 1000
      const signature = sign('session:' + expiry + ':' + process.env.ADMIN_PASSWORD).toString('hex')
      setCookie(event, 'trama', expiry + '.' + signature, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge,
        secure: getRequestURL(event).protocol === 'https:',
      })
      return { ok: true }
    }
    throw missing()
  }
  if (resource === 'shared') {
    if (!id || !/^[\da-f]{48}$/.test(id)) throw missing()
    if (parts.length === 3 && child === 'accounts') {
      if (method === 'POST') limit(event, 'account-submissions', 10)
      return portalAccounts(db, event, id)
    }
    if (method === 'GET' && parts.length === 2) {
      const p = await db.project.findUnique({
        where: { token: id },
        include: {
          ...relations,
          resources: { ...relations.resources, where: { visible: true } },
          movements: {
            ...relations.movements,
            where: { kind: { not: 'EXPENSE' }, project: { financesVisible: true } },
          },
        },
      })
      if (!p) throw missing()
      return present(p, true)
    }
    if (method === 'GET' && parts.length === 4 && item) {
      if (child === 'files') return download(db, event, { token: id }, item, true)
      if (child === 'secrets') return reveal(db, { token: id }, item, true)
    }
    if (method === 'POST' && parts.length === 3 && child === 'feedback') {
      limit(event, 'feedback', 20)
      return addFeedback(db, event, { token: id })
    }
    if (method === 'POST' && parts.length === 4 && item) {
      limit(event, 'actions', 30)
      if (child === 'decisions') return decideBudget(db, event, id, item)
      if (child === 'bug-tasks') return convertBug(db, { token: id }, item)
    }
    throw missing()
  }
  if (!validSession(event))
    throw createError({ statusCode: 401, message: 'Ingresá para ver tus proyectos' })
  if (resource !== 'projects' || parts.length > 4) throw missing()
  if (!id) {
    if (method === 'GET')
      return (await db.project.findMany({ orderBy: { createdAt: 'desc' }, include: relations })).map(
        (p) => present(p),
      )
    if (method === 'POST') return db.project.create({ data: await parse(event, project) })
    throw missing()
  }
  const where = { id }
  if (!child) {
    if (method === 'PATCH')
      return db.project.update({ where, data: await parse(event, project.partial()) })
    if (method === 'DELETE') return db.project.delete({ where })
  }
  if (child === 'link' && !item && ['POST', 'DELETE'].includes(method))
    return db.project.update({
      where,
      data: { token: method === 'POST' ? randomBytes(24).toString('hex') : null },
    })
  const scoped = { id: item!, projectId: id }
  if (child === 'files' && item && method === 'GET') return download(db, event, where, item, false)
  if (child === 'secrets' && item && method === 'GET') return reveal(db, where, item, false)
  if (child === 'feedback' && !item && method === 'POST') return addFeedback(db, event, where)
  if (child === 'bug-tasks' && item && method === 'POST') return convertBug(db, where, item)
  if (child === 'resources') return editResource(db, event, id, item)
  if (child === 'sprints') return editSprint(db, event, id, item)
  if (child === 'accounts') return handleAccounts(db, event, id, item)
  if (child === 'milestones') {
    if (method === 'POST') limit(event, 'milestones', 12)
    return handleMilestone(db, event, id, item)
  }
  if (child === 'movements') return editMovement(db, event, id, item)
  if (child === 'tasks') {
    if (!item && method === 'POST') {
      const data = await parse(event, task)
      return db.$transaction(
        async (tx) => {
          await checkSprint(tx, id, data.sprintId)
          return tx.task.create({ data: { ...data, projectId: id } })
        },
        { isolationLevel: 'Serializable' },
      )
    }
    if (item && method === 'PATCH') {
      const data = await parse(event, task.partial())
      return db.$transaction(
        async (tx) => {
          const original = await tx.task.findUniqueOrThrow({ where: scoped, select: { sprintId: true } })
          if (data.sprintId !== original.sprintId) await checkSprint(tx, id, data.sprintId)
          const saved = await tx.task.update({ where: scoped, data })
          if (data.status && saved.feedbackId)
            await tx.feedback.update({
              where: { id: saved.feedbackId, projectId: id },
              data: { resolved: data.status === 'DONE' },
            })
          if (saved.sprintId && saved.status !== 'DONE') {
            await detachReopened(tx, id, { id: item })
            return tx.task.findUniqueOrThrow({ where: scoped })
          }
          return saved
        },
        { isolationLevel: 'Serializable' },
      )
    }
    if (item && method === 'DELETE') return db.task.delete({ where: scoped })
  }
  if (child === 'feedback' && item) {
    if (method === 'PATCH') {
      const data = await parse(event, z.strictObject({ resolved: z.boolean() }))
      return db.$transaction(
        async (tx) => {
          await tx.task.updateMany({
            where: { projectId: id, feedbackId: item },
            data: { status: data.resolved ? 'DONE' : 'TODO' },
          })
          if (!data.resolved) await detachReopened(tx, id, { feedbackId: item })
          return tx.feedback.update({ where: scoped, data })
        },
        { isolationLevel: 'Serializable' },
      )
    }
    if (method === 'DELETE') return db.feedback.delete({ where: scoped })
  }
  throw missing()
}

export default defineEventHandler(async (event) => {
  try {
    return await handle(event)
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      getRouterParam(event, 'path')?.endsWith('/milestones')
    )
      throw createError({
        statusCode: 409,
        message:
          'Ya registraste este hito con la misma fecha y versión. Revisá el historial para enviar el aviso.',
      })
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code))
      throw createError({
        statusCode: 409,
        message: 'El registro cambió durante la operación. Revisá el estado actualizado.',
      })
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2025', 'P2003'].includes(error.code))
      throw missing()
    if (isError(error)) throw error
    console.error('Error en la API', error instanceof Error ? error.name : 'desconocido')
    throw createError({
      statusCode: 500,
      message: 'No se pudo completar la operación. Revisá la conexión a la base.',
    })
  }
})
