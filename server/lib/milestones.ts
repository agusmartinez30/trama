import { z } from 'zod'
import { createError, type H3Event } from 'h3'
import type { PrismaClient } from '@prisma/client'
import { milestoneKinds } from '../../shared/model'
import { parse, missing } from './details'
import { email, sendMilestone, smtpConfig } from './mail'

const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\r\n\x00-\x1f\x7f]*$/)
const milestone = z
  .strictObject({
    kind: z.enum(['IOS', 'ANDROID', 'BOTH', 'CUSTOM']),
    title: line(120).default(''),
    version: line(40).default(''),
    date: z.iso.date(),
    notes: z.string().trim().max(2000).default(''),
    clientEmail: email.nullable().optional(),
    notify: z.boolean().default(false),
  })
  .refine((m) => m.kind !== 'CUSTOM' || !!m.title)
const requestMail = z.strictObject({ clientEmail: email, confirmUncertain: z.boolean().optional() })
const conflict = (message: string) => createError({ statusCode: 409, message })

async function deliver(
  db: PrismaClient,
  projectId: string,
  id: string,
  to: string,
  confirmUncertain = false,
) {
  const config = smtpConfig()
  if (!config) throw conflict('Configurá el correo SMTP antes de enviar el aviso.')
  const attemptedAt = new Date()
  const claim = await db.milestone.updateMany({
    where: {
      id,
      projectId,
      OR: [
        { mailStatus: { in: ['UNSENT', 'FAILED'] } },
        ...(confirmUncertain
          ? [
              { mailStatus: 'UNCERTAIN' as const },
              { mailStatus: 'SENDING' as const, attemptedAt: { lt: new Date(Date.now() - 300000) } },
            ]
          : []),
      ],
    },
    data: { recipient: to, attemptedAt, mailStatus: 'SENDING' },
  })
  if (!claim.count) throw conflict('El aviso no está disponible para envío. Revisá su estado.')
  const item = await db.milestone.findUniqueOrThrow({
    where: { id, projectId },
    include: { project: { select: { name: true, client: true } } },
  })
  const status = await sendMilestone(config, to, item.project, item)
  await db.milestone.updateMany({
    where: { id, projectId, mailStatus: 'SENDING', attemptedAt },
    data: { mailStatus: status, sentAt: status === 'SENT' ? new Date() : null },
  })
  return { id, mailStatus: status }
}
export async function handleMilestone(db: PrismaClient, event: H3Event, projectId: string, id?: string) {
  if (event.method === 'DELETE' && id) {
    const removed = await db.milestone.deleteMany({
      where: {
        projectId,
        id,
        OR: [{ mailStatus: { not: 'SENDING' } }, { attemptedAt: { lt: new Date(Date.now() - 300000) } }],
      },
    })
    if (!removed.count) throw conflict('El hito ya no está disponible o se está enviando el aviso.')
    return { ok: true }
  }
  if (event.method !== 'POST') throw missing()
  if (id) {
    const { clientEmail, confirmUncertain } = await parse(event, requestMail)
    return deliver(db, projectId, id, clientEmail, confirmUncertain)
  }
  const { notify, clientEmail, kind, title, ...fields } = await parse(event, milestone)
  if (notify && !clientEmail)
    throw createError({ statusCode: 400, message: 'Falta el correo del cliente.' })
  const record = await db.$transaction(async (tx) => {
    if (clientEmail) await tx.project.update({ where: { id: projectId }, data: { clientEmail } })
    return tx.milestone.create({
      data: { projectId, kind, title: kind === 'CUSTOM' ? title : milestoneKinds[kind], ...fields },
    })
  })
  if (notify && clientEmail && smtpConfig()) return deliver(db, projectId, record.id, clientEmail)
  return { id: record.id, mailStatus: record.mailStatus }
}
