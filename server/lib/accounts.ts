import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'
import { createError, setHeader, type H3Event } from 'h3'
import { encrypt, decrypt, parse, text, missing } from './details'

const profile = z.strictObject({
  provider: text(80),
  username: text(180),
  owner: z.string().trim().max(120),
  url: z.union([
    z.literal(''),
    z
      .url({ protocol: /^https$/ })
      .max(2048)
      .refine((value) => {
        const url = new URL(value)
        return !url.username && !url.password
      }),
  ]),
})
const submission = profile.extend({
  notes: z.string().trim().max(1000).default(''),
})
const account = submission.extend({
  password: z.string().min(1).max(512).nullable().optional(),
})
const sharing = z.union([
  z.strictObject({ sharedWithClient: z.literal(true), preview: profile }),
  z.strictObject({ sharedWithClient: z.literal(false) }),
])
const orderBy = [{ provider: 'asc' as const }, { createdAt: 'asc' as const }]

export async function portalAccounts(db: PrismaClient, event: H3Event, token: string) {
  setHeader(event, 'Cache-Control', 'private, no-store')
  if (event.method === 'GET') {
    const project = await db.project.findUnique({
      where: { token },
      select: {
        accounts: {
          where: { sharedWithClient: true },
          select: { id: true, provider: true, username: true, owner: true, url: true },
          orderBy,
        },
      },
    })
    if (!project) throw missing()
    return project.accounts
  }
  if (event.method !== 'POST') throw missing()
  const fields = await parse(event, submission)
  await db.project.update({
    where: { token },
    data: { accounts: { create: { ...fields, submittedByClient: true, sharedWithClient: false } } },
    select: { id: true },
  })
  return { ok: true }
}

// The administration route is separate from the portal's limited account view.
export async function handleAccounts(db: PrismaClient, event: H3Event, projectId: string, id?: string) {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const method = event.method
  const where = { id: id!, projectId }
  if (!id && method === 'GET') {
    const rows = await db.serviceAccount.findMany({
      where: { projectId },
      orderBy,
    })
    return rows.map(({ secret, ...entry }) => ({ ...entry, hasSecret: !!secret }))
  }
  if (id && method === 'POST') {
    const entry = await db.serviceAccount.findUnique({ where, select: { secret: true } })
    if (!entry?.secret) throw missing()
    return { password: decrypt(projectId, entry.secret, true) }
  }
  if (id && method === 'DELETE') await db.serviceAccount.delete({ where })
  else if ((!id && method === 'POST') || (id && method === 'PATCH')) {
    const body = await parse(event, id ? z.union([account, sharing]) : account)
    if ('sharedWithClient' in body) {
      // Only publish the profile that the administrator actually reviewed.
      const result = await db.serviceAccount.updateMany({
        where: { ...where, ...(body.sharedWithClient ? body.preview : {}) },
        data: { sharedWithClient: body.sharedWithClient },
      })
      if (!result.count)
        throw createError({
          statusCode: 409,
          message: 'La cuenta cambió o ya no existe. Actualizá la lista antes de compartirla.',
        })
      return { ok: true }
    }
    const { password, ...fields } = body
    const secret =
      password === undefined ? undefined : password === null ? null : encrypt(projectId, password, true)
    if (id)
      await db.serviceAccount.update({ where, data: { ...fields, secret, sharedWithClient: false } })
    else await db.serviceAccount.create({ data: { ...fields, projectId, secret } })
  } else throw missing()
  return { ok: true }
}
