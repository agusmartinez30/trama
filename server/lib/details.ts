import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { createError, getHeader, readMultipartFormData, readBody, setHeader, type H3Event } from 'h3'
import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { smtpConfig } from './mail'
import { currencies, resourceKinds, maxBytes, maxFiles } from '../../shared/model'

export const missing = () => createError({ statusCode: 404, message: 'Recurso no disponible' })
const invalid = (message = 'Revisá los datos ingresados') => createError({ statusCode: 400, message })
export const text = (max: number) => z.string().trim().min(1).max(max)
const resource = z
  .strictObject({
    title: text(100),
    kind: z.enum(Object.keys(resourceKinds) as (keyof typeof resourceKinds)[]),
    url: z.union([
      z.literal(''),
      z
        .url({ protocol: /^https?$/ })
        .max(2048)
        .refine((v) => {
          const url = new URL(v)
          return !url.username && !url.password
        }),
    ]),
    username: z.string().trim().max(150),
    password: z.string().max(250).nullable().optional(),
    visible: z.boolean(),
    notes: z.string().trim().max(1000),
  })
  .refine((v) => (v.kind === 'ACCOUNT' ? !!v.username : !!v.url))
const movement = z.strictObject({
  concept: text(120),
  kind: z.enum(['BUDGET', 'PAYMENT', 'EXPENSE']),
  currency: z.enum(currencies),
  amount: z
    .string()
    .regex(/^\d{1,12}(\.\d{1,2})?$/)
    .refine((n) => Number(n) > 0),
  approved: z.boolean().default(false),
  notes: z.string().trim().max(1500),
  date: z.iso.date(),
  removeFiles: z.array(text(50)).max(maxFiles).default([]),
})
const feedback = z.strictObject({ author: text(70), body: text(2000), type: z.enum(['BUG', 'NOTE']) })
const meta = { select: { id: true, filename: true, size: true } }
export const relations = {
  sprints: { orderBy: [{ position: 'asc' }, { id: 'asc' }] },
  milestones: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] },
  tasks: { orderBy: { createdAt: 'asc' } },
  feedback: {
    orderBy: { createdAt: 'desc' },
    include: { files: meta, task: { select: { id: true, title: true, status: true } } },
  },
  resources: { orderBy: { createdAt: 'desc' } },
  movements: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], include: { files: meta } },
} satisfies Prisma.ProjectInclude
type FullProject = Prisma.ProjectGetPayload<{ include: typeof relations }>
export function present(p: FullProject, guest = false) {
  const { token, favorite, resources, movements, clientEmail, milestones, ...project } = p
  return {
    ...project,
    ...(guest ? {} : { token, favorite, clientEmail, mailReady: !!smtpConfig() }),
    milestones: guest
      ? milestones.map(({ id, title, date, kind, version, notes }) => ({
          id,
          title,
          date,
          kind,
          version,
          notes,
        }))
      : milestones,
    resources: resources
      .filter((r) => !guest || r.visible)
      .map(({ secret, ...item }) => ({ ...item, hasSecret: !!secret })),
    movements: guest
      ? p.financesVisible
        ? movements.filter((m) => m.kind !== 'EXPENSE')
        : []
      : movements,
  }
}

export async function parse<S extends z.ZodType>(event: H3Event, schema: S): Promise<z.output<S>> {
  if (Number(getHeader(event, 'content-length')) > 24000) throw invalid()
  return validate(schema, await readBody(event))
}
function validate<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (!result.success) throw invalid()
  return result.data
}
function validFile(name: string, data: Buffer) {
  switch (name.split('.').pop()?.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return data.subarray(0, 3).toString('hex') === 'ffd8ff'
    case 'png':
      return data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    case 'webp':
      return data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP'
    case 'pdf':
      return data.subarray(0, 5).toString() === '%PDF-'
    case 'mp4':
      return data.subarray(4, 8).toString() === 'ftyp'
    case 'txt':
    case 'log':
      return !data.includes(0) && !data.toString('utf8').includes('\uFFFD')
    default:
      return false
  }
}
type Upload = { filename: string; size: number; data: Uint8Array<ArrayBuffer> }
async function payload<S extends z.ZodType>(event: H3Event, schema: S) {
  const files: Upload[] = []
  if (!getHeader(event, 'content-type')?.startsWith('multipart/form-data'))
    return { fields: await parse(event, schema), files }
  const length = Number(getHeader(event, 'content-length'))
  if (!length || length > maxBytes + 32000) throw invalid('El envío admite hasta 15 MB en total.')
  const parts = await readMultipartFormData(event)
  const json = parts?.find((part) => part.name === 'fields')
  if (!parts || !json || json.data.length > 24000 || parts.length > maxFiles + 1) throw invalid()
  let body: unknown
  try {
    body = JSON.parse(json.data.toString())
  } catch {
    throw invalid()
  }
  const fields = validate(schema, body)
  let total = 0
  for (const part of parts) {
    if (part === json) continue
    const filename = part.filename?.replace(/[\x00-\x1f\x7f/\\]/g, '_').trim()
    const size = part.data.length
    total += size
    if (
      part.name !== 'files' ||
      !filename ||
      filename.length > 180 ||
      !size ||
      total > maxBytes ||
      !validFile(filename, part.data)
    )
      throw invalid(
        'Revisá los archivos. Usá imágenes, PDF, MP4, TXT o LOG válidos de hasta 15 MB en total.',
      )
    files.push({ filename, size, data: new Uint8Array(part.data) })
  }
  return { fields, files }
}
export async function addFeedback(
  db: PrismaClient,
  event: H3Event,
  where: Prisma.ProjectWhereUniqueInput,
) {
  const { fields, files } = await payload(event, feedback)
  await db.project.update({
    where,
    data: { feedback: { create: { ...fields, ...(files.length ? { files: { create: files } } : {}) } } },
    select: { id: true },
  })
  return { ok: true }
}

// A different key per project keeps encrypted credentials scoped to that project.
const key = (projectId: string, service: boolean) =>
  Buffer.from(
    hkdfSync(
      'sha256',
      process.env.SESSION_SECRET!,
      projectId,
      service ? 'trama/service-account' : 'trama/test-account',
      32,
    ),
  )
export function encrypt(projectId: string, password: string, service = false) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(projectId, service), nonce)
  return Buffer.concat([
    nonce,
    cipher.update(password, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64')
}
export function decrypt(projectId: string, secret: string, service = false) {
  const bytes = Buffer.from(secret, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key(projectId, service), bytes.subarray(0, 12))
  decipher.setAuthTag(bytes.subarray(-16))
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString()
}
export async function download(
  db: PrismaClient,
  event: H3Event,
  project: Prisma.ProjectWhereInput,
  id: string,
  guest: boolean,
) {
  const file = await db.attachment.findFirst({
    where: {
      id,
      OR: [
        { feedback: { project } },
        {
          movement: {
            project: guest ? { ...project, financesVisible: true } : project,
            ...(guest ? { kind: { not: 'EXPENSE' as const } } : {}),
          },
        },
      ],
    },
  })
  if (!file) throw missing()
  setHeader(event, 'Content-Type', 'application/octet-stream')
  setHeader(
    event,
    'Content-Disposition',
    "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename),
  )
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Content-Security-Policy', "default-src 'none'; sandbox")
  setHeader(event, 'Cache-Control', 'private, no-store')
  return Buffer.from(file.data)
}
export async function reveal(
  db: PrismaClient,
  project: Prisma.ProjectWhereInput,
  id: string,
  guest: boolean,
) {
  const item = await db.resource.findFirst({
    where: { id, project, ...(guest ? { visible: true } : {}) },
  })
  if (!item?.secret) throw missing()
  return { password: decrypt(item.projectId, item.secret) }
}
export async function editResource(db: PrismaClient, event: H3Event, projectId: string, id?: string) {
  const where = { id: id!, projectId }
  if (event.method === 'DELETE' && id) await db.resource.delete({ where })
  else if ((event.method === 'POST' && !id) || (event.method === 'PATCH' && id)) {
    const { password, ...fields } = await parse(event, resource)
    const secret =
      fields.kind !== 'ACCOUNT'
        ? null
        : password === undefined
          ? undefined
          : password
            ? encrypt(projectId, password)
            : null
    const data = { ...fields, secret, username: fields.kind === 'ACCOUNT' ? fields.username : '' }
    if (id) await db.resource.update({ where, data })
    else await db.resource.create({ data: { ...data, projectId } })
  } else throw missing()
  return { ok: true }
}
export async function editMovement(db: PrismaClient, event: H3Event, projectId: string, id?: string) {
  const where = { id: id!, projectId }
  if (event.method === 'DELETE' && id) await db.movement.delete({ where })
  else if ((event.method === 'POST' && !id) || (event.method === 'PATCH' && id)) {
    const { fields, files } = await payload(event, movement)
    const { removeFiles, ...data } = fields
    if (!id) await db.movement.create({ data: { ...data, projectId, files: { create: files } } })
    else
      await db.$transaction(
        async (tx) => {
          const old = await tx.movement.findUnique({ where, include: { files: meta } })
          if (!old) throw missing()
          if (old.decidedAt)
            throw conflict(
              'Este presupuesto ya recibió una respuesta. Creá otro para enviar una propuesta nueva.',
            )
          if (old.kind !== data.kind) throw invalid()
          const keep = old.files.filter((f) => !removeFiles.includes(f.id))
          if (
            keep.length + files.length > maxFiles ||
            [...keep, ...files].reduce((s, f) => s + f.size, 0) > maxBytes
          )
            throw invalid('Máximo 4 archivos y 15 MB en total.')
          await tx.movement.update({
            where,
            data: {
              ...data,
              revision: { increment: 1 },
              files: { deleteMany: { id: { in: removeFiles } }, create: files },
            },
          })
        },
        { isolationLevel: 'Serializable' },
      )
  } else throw missing()
  return { ok: true }
}

const conflict = (message: string) => createError({ statusCode: 409, message })

export async function decideBudget(db: PrismaClient, event: H3Event, token: string, id: string) {
  const { decision, author, comment, revision } = await parse(
    event,
    z.strictObject({
      decision: z.enum(['APPROVE', 'REJECT']),
      author: text(70),
      comment: z.string().trim().max(1000).default(''),
      revision: z.int().positive(),
    }),
  )
  const target = { id, kind: 'BUDGET' as const, project: { token, financesVisible: true } }
  const updated = await db.movement.updateMany({
    where: { ...target, approved: false, decidedAt: null, revision },
    data: {
      approved: decision === 'APPROVE',
      decidedAt: new Date(),
      decidedBy: author,
      decisionNote: comment || null,
    },
  })
  if (!updated.count) {
    if (!(await db.movement.findFirst({ where: target, select: { id: true } }))) throw missing()
    throw conflict(
      'El presupuesto cambió o ya fue respondido. Cerrá esta ventana y revisá la versión actual.',
    )
  }
  return { ok: true }
}

export async function convertBug(db: PrismaClient, project: Prisma.ProjectWhereUniqueInput, id: string) {
  return db.$transaction(
    async (tx) => {
      const bug = await tx.feedback.findFirst({
        where: { id, project, type: 'BUG' },
        select: { body: true, projectId: true, resolved: true, task: { select: { id: true } } },
      })
      if (!bug) throw missing()
      if (bug.task) throw conflict('Este bug ya tiene una tarea vinculada.')
      if (bug.resolved) throw conflict('El bug ya está resuelto.')
      const body = Array.from(bug.body.replace(/\s+/g, ' '))
      const title = body.length > 150 ? body.slice(0, 149).join('') + '…' : body.join('')
      return tx.task.create({
        data: { projectId: bug.projectId, feedbackId: id, title },
        select: { id: true },
      })
    },
    { isolationLevel: 'Serializable' },
  )
}
