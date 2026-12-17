import { createServer } from 'node:net'
import { once } from 'node:events'

// Only accepts mail into memory. No relay or network delivery.
export async function captureMail() {
  const messages = []
  const server = createServer((socket) => {
    socket.setEncoding('utf8')
    let pending = '',
      data = false,
      lines = [],
      recipient = ''
    socket.write('220 localhost ESMTP test\r\n')
    socket.on('data', (chunk) => {
      pending += chunk
      let i
      while ((i = pending.indexOf('\r\n')) >= 0) {
        const line = pending.slice(0, i)
        pending = pending.slice(i + 2)
        if (data) {
          if (line !== '.') {
            lines.push(line)
            continue
          }
          messages.push({ recipient, source: lines.join('\n') })
          data = false
          socket.write('250 2.0.0 Captured\r\n')
        } else if (line.startsWith('EHLO') || line.startsWith('HELO')) socket.write('250 localhost\r\n')
        else if (line.startsWith('RCPT TO:')) {
          recipient = line
          socket.write(line.includes('reject@example.com') ? '550 5.1.1 Failed\r\n' : '250 OK\r\n')
        } else if (line === 'DATA') {
          lines = []
          data = true
          socket.write('354 End with dot\r\n')
        } else if (line === 'QUIT') socket.end('221 Bye\r\n')
        else socket.write('250 OK\r\n')
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { messages, port: String(server.address().port), stop: () => server.close() }
}
