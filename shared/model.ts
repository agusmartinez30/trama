export const states = {
  ACTIVE: 'En curso',
  REVIEW: 'En revisión',
  PLANNED: 'Planificado',
  PAUSED: 'En pausa',
  DONE: 'Finalizado',
}
export const stages = { TODO: 'Pendiente', DOING: 'En curso', DONE: 'Hecha' }
export type ProjectStatus = keyof typeof states
export type TaskStatus = keyof typeof stages
export interface Task {
  id: string
  sprintId: string | null
  feedbackId: string | null
  title: string
  assignee: string
  status: TaskStatus
  deadline: string | null
}
export interface Feedback {
  id: string
  task: Pick<Task, 'id' | 'title' | 'status'> | null
  projectId: string
  files: Attachment[]
  body: string
  author: string
  type: 'BUG' | 'NOTE'
  resolved: boolean
  createdAt: string
}
export interface Project {
  id: string
  name: string
  client: string
  clientEmail?: string | null
  mailReady?: boolean
  milestones: Milestone[]
  description: string
  deadline: string | null
  status: ProjectStatus
  cover: number
  favorite?: boolean
  token?: string | null
  tasks: Task[]
  sprints: Sprint[]
  feedback: Feedback[]
  resources: Resource[]
  financesVisible: boolean
  movements: Movement[]
}
export const sprintStates = { PLANNED: 'Planificada', ACTIVE: 'En curso', DONE: 'Finalizada' }
export interface Sprint {
  id: string
  name: string
  goal: string
  startDate: string | null
  endDate: string | null
  state: keyof typeof sprintStates
  position: number
}
export interface ServiceAccount {
  id: string
  provider: string
  username: string
  owner: string
  url: string
  notes?: string
  hasSecret?: boolean
  sharedWithClient?: boolean
  submittedByClient?: boolean
}
export const taskGroup = (p: Project, t: Task) =>
  p.sprints?.find((s) => s.id === t.sprintId)?.name || 'Backlog'
export const milestoneKinds = {
  IOS: 'App aprobada en iOS',
  ANDROID: 'App aprobada en Android',
  BOTH: 'App aprobada en iOS y Android',
  CUSTOM: 'Otro hito',
}
export type MilestoneKind = keyof typeof milestoneKinds
export interface Milestone {
  id: string
  kind: MilestoneKind
  title: string
  version: string
  date: string
  notes: string
  mailStatus?: 'UNSENT' | 'SENDING' | 'SENT' | 'FAILED' | 'UNCERTAIN'
  recipient?: string | null
  sentAt?: string | null
  attemptedAt?: string | null
}
export function milestoneMessage(
  project: Pick<Project, 'name' | 'client'>,
  item: Pick<Milestone, 'title' | 'version' | 'date' | 'notes'>,
) {
  const name = project.name.replace(/[\r\n]+/g, ' ')
  const subject = name + ' · ' + item.title
  const headline = item.title + (item.version ? ' · Versión ' + item.version : '')
  const greeting = 'Hola, ' + project.client + '.'
  const intro = 'Tenemos una novedad sobre ' + name + '.'
  const date = dateLabel(item.date)
  const body = [greeting, intro, headline, date, item.notes, 'Trama'].filter(Boolean).join('\n\n')
  return { subject, headline, greeting, intro, date, body }
}
export interface Attachment {
  id: string
  filename: string
  size: number
}
export const resourceKinds = {
  WEB: 'Web',
  IOS: 'iOS',
  ANDROID: 'Android',
  APP_STORE: 'App Store',
  PLAY_STORE: 'Google Play',
  TESTFLIGHT: 'TestFlight',
  ACCOUNT: 'Usuario de prueba',
  OTHER: 'Otro enlace',
}
export interface Resource {
  id: string
  kind: keyof typeof resourceKinds
  title: string
  url: string
  username: string
  notes: string
  hasSecret: boolean
  visible: boolean
}
export const movementKinds = { BUDGET: 'Presupuesto', PAYMENT: 'Pago recibido', EXPENSE: 'Gasto' }
export const currencies = ['ARS', 'USD', 'EUR'] as const
export type Currency = (typeof currencies)[number]
export interface Movement {
  id: string
  kind: keyof typeof movementKinds
  concept: string
  currency: Currency
  amount: string
  approved: boolean
  revision: number
  decidedAt: string | null
  decidedBy: string | null
  decisionNote: string | null
  date: string
  notes: string
  files: Attachment[]
}
export function budgetState(m: Movement) {
  return m.approved ? 'Aprobado' : m.decidedAt ? 'Rechazado' : 'Pendiente'
}
export function summary(items: Movement[], currency: Currency) {
  let budget = BigInt(0),
    payments = BigInt(0),
    expenses = BigInt(0)
  for (const m of items) {
    if (m.currency !== currency) continue
    const [whole, fraction = ''] = m.amount.split('.')
    const cents = BigInt(whole!) * BigInt(100) + BigInt(fraction.padEnd(2, '0'))
    if (m.kind === 'BUDGET' && m.approved) budget += cents
    if (m.kind === 'PAYMENT') payments += cents
    if (m.kind === 'EXPENSE') expenses += cents
  }
  return { budget, payments, expenses, pending: budget - payments, net: payments - expenses }
}
export const maxFiles = 4
export const maxBytes = 15 * 1024 * 1024
export const fileTypes = '.png,.jpg,.jpeg,.webp,.pdf,.mp4,.txt,.log'
export function fileSize(size: number) {
  return size >= 1048576 ? (size / 1048576).toFixed(1) + ' MB' : Math.ceil(size / 1024) + ' KB'
}
export function taskGroups(project: Project) {
  const buckets = new Map<string | null, Task[]>()
  for (const task of project.tasks) {
    const key = task.sprintId ?? null
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(task)
  }
  return [...(project.sprints ?? []), null].map((phase, index) => {
    const id = phase?.id ?? null
    const tasks = buckets.get(id) ?? []
    const done = tasks.filter((task) => task.status === 'DONE').length
    const total = tasks.length
    const ratio = phase?.state === 'DONE' ? 1 : total ? done / total : 0
    return {
      id,
      phase,
      index,
      name: phase?.name ?? 'Backlog',
      tasks,
      done,
      total,
      ratio,
      percent: Math.round(ratio * 100),
    }
  })
}

export function projectProgress(project: Project) {
  const groups = taskGroups(project)
  const backlog = groups.pop()!
  const current =
    groups.find((g) => g.phase?.state === 'ACTIVE') ?? (groups.length === 1 ? groups[0] : undefined)
  // Average the unrounded ratios so every stage has the same weight.
  const overall =
    groups.length > 1
      ? Math.round((groups.reduce((sum, g) => sum + g.ratio, 0) * 100) / groups.length)
      : null
  return { current, overall, count: groups.length, backlog }
}
export function dateLabel(value?: string | null) {
  if (!value) return 'Sin fecha'
  const [y, m, d] = value.slice(0, 10).split('-')
  return (
    Number(d) +
    ' ' +
    ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m) - 1] +
    ' ' +
    y
  )
}
export function initials(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((v) => v[0])
    .join('')
    .toUpperCase()
}
