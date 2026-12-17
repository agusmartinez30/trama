import nodemailer from 'nodemailer'
import { z } from 'zod'
import type { Milestone, Project } from '@prisma/client'
import { milestoneMessage } from '../../shared/model'

export const email = z.string().trim().max(254).pipe(z.email())
export function smtpConfig() {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, SMTP_FROM: sender } = process.env
  const port = Number(process.env.SMTP_PORT || 587)
  const from = email.safeParse(sender)
  if (!host || !from.success || !Number.isInteger(port) || port < 1 || port > 65535) return null
  const local = host === '127.0.0.1' || host === 'localhost' || host === '::1'
  if (!local && (!user || !pass)) return null
  return {
    from: from.data,
    options: {
      host,
      port,
      secure: port === 465,
      requireTLS: !local && port !== 465,
      auth: user && pass ? { user, pass } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      disableFileAccess: true,
      disableUrlAccess: true,
    },
  }
}
function escapeHTML(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
export async function sendMilestone(
  config: NonNullable<ReturnType<typeof smtpConfig>>,
  to: string,
  project: Pick<Project, 'name' | 'client'>,
  item: Milestone,
) {
  const message = milestoneMessage(project, item)
  const html = `<div style="font:16px/1.6 Arial,sans-serif;color:#192237;max-width:550px;margin:auto;padding:28px">
    <strong style="color:#435bee;font-size:22px">Trama</strong>
    <p>${escapeHTML(message.greeting)}</p><p>${escapeHTML(message.intro)}</p>
    <div style="padding:20px;background:#eff2ff;border-radius:12px">
      <strong style="font-size:19px">${escapeHTML(message.headline)}</strong><br>
      <span style="color:#536186">${message.date}</span>
    </div>
    ${item.notes ? '<p>' + escapeHTML(item.notes).replaceAll('\n', '<br>') + '</p>' : ''}
  </div>`
  const transport = nodemailer.createTransport(config.options)
  try {
    const info = await transport.sendMail({
      from: { name: 'Trama', address: config.from },
      to: { name: '', address: to },
      subject: message.subject,
      text: message.body,
      html,
      messageId: '<hito-' + item.id + '@' + config.from.split('@')[1] + '>',
    })
    return info.accepted.length ? 'SENT' : 'FAILED'
  } catch (error) {
    const e = error as { code?: string; responseCode?: number; command?: string }
    // If the connection broke after DATA we can't tell whether the server accepted it.
    if (
      e.responseCode ||
      ['EAUTH', 'EENVELOPE', 'EDNS', 'ECONNECTION'].includes(e.code || '') ||
      e.command === 'CONN'
    )
      return 'FAILED'
    return 'UNCERTAIN'
  } finally {
    transport.close()
  }
}
