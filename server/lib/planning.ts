import type { Prisma, PrismaClient } from '@prisma/client'
import { createError, type H3Event } from 'h3'
import { z } from 'zod'
import { text, parse, missing } from './details'

const dates = z.iso.date().nullable()
const fields = z
  .strictObject({
    name: text(90),
    goal: z.string().trim().max(1000),
    startDate: dates,
    endDate: dates,
  })
  .refine((s) => !s.startDate || !s.endDate || s.startDate <= s.endDate)
const command = z.strictObject({ action: z.enum(['start', 'finish', 'reopen', 'up', 'down']) })
const conflict = (message: string) => createError({ statusCode: 409, message })

export async function editSprint(db: PrismaClient, event: H3Event, projectId: string, id?: string) {
  const method = event.method
  if (!id && method === 'POST') {
    const data = await parse(event, fields)
    return db.$transaction(
      async (tx) => {
        const last = await tx.sprint.aggregate({ where: { projectId }, _max: { position: true } })
        return tx.sprint.create({
          data: { ...data, projectId, position: (last._max.position ?? 0) + 1 },
        })
      },
      { isolationLevel: 'Serializable' },
    )
  }
  if (!id) throw missing()
  const where = { id, projectId }
  if (method === 'DELETE') return db.sprint.delete({ where })
  if (method !== 'PATCH') throw missing()
  const data = await parse(event, z.union([fields, command]))
  if (!('action' in data)) return db.sprint.update({ where, data })
  return db.$transaction(
    async (tx) => {
      const stages = await tx.sprint.findMany({
        where: { projectId },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
      })
      const index = stages.findIndex((s) => s.id === id)
      const sprint = stages[index]
      if (!sprint) throw missing()
      if (data.action === 'up' || data.action === 'down') {
        const other = stages[index + (data.action === 'up' ? -1 : 1)]
        if (!other) throw conflict('La etapa ya está en el extremo de la lista.')
        await tx.sprint.update({
          where: { id: other.id, projectId },
          data: { position: sprint.position },
        })
        return tx.sprint.update({ where, data: { position: other.position } })
      }
      if (data.action === 'start' && sprint.state === 'PLANNED') {
        if (stages.some((s) => s.state === 'ACTIVE'))
          throw conflict('Finalizá la etapa en curso antes de iniciar otra.')
        return tx.sprint.update({ where, data: { state: 'ACTIVE' } })
      }
      if (data.action === 'finish' && sprint.state === 'ACTIVE') {
        await tx.task.updateMany({
          where: { projectId, sprintId: id, status: { not: 'DONE' } },
          data: { sprintId: null },
        })
        return tx.sprint.update({ where, data: { state: 'DONE' } })
      }
      if (data.action === 'reopen' && sprint.state === 'DONE')
        return tx.sprint.update({ where, data: { state: 'PLANNED' } })
      throw conflict('La etapa cambió. Revisá el estado actual.')
    },
    { isolationLevel: 'Serializable' },
  )
}

export async function checkSprint(
  tx: Prisma.TransactionClient,
  projectId: string,
  sprintId: string | null | undefined,
) {
  if (!sprintId) return
  const sprint = await tx.sprint.findUnique({ where: { id: sprintId, projectId } })
  if (!sprint) throw missing()
  if (sprint.state === 'DONE') throw conflict('Reabrí la etapa antes de agregar tareas.')
}

// A reopened task belongs in the backlog if the sprint is already closed.
export async function detachReopened(
  tx: Prisma.TransactionClient,
  projectId: string,
  task: Prisma.TaskWhereInput,
) {
  await tx.task.updateMany({
    where: { ...task, projectId, status: { not: 'DONE' }, sprint: { state: 'DONE' } },
    data: { sprintId: null },
  })
}
