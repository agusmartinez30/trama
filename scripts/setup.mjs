import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
const secret = (size) => randomBytes(size).toString('base64url')
if (!existsSync('.env')) {
  writeFileSync(
    '.env',
    [
      'DATABASE_URL="postgresql://trama:' + secret(20) + '@127.0.0.1:55432/trama"',
      'ADMIN_PASSWORD="' + secret(15) + '"',
      'SESSION_SECRET="' + secret(36) + '"',
      'SMTP_HOST=""',
      'SMTP_PORT="587"',
      'SMTP_USER=""',
      'SMTP_PASS=""',
      'SMTP_FROM=""',
      '',
    ].join('\n'),
    { flag: 'wx', mode: 0o600 },
  )
}
console.log('Usá ADMIN_PASSWORD de .env para ingresar.')
