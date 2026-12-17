import EmbeddedPostgres from 'embedded-postgres'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

process.loadEnvFile()
const url = new URL(process.env.DATABASE_URL)
if (url.hostname !== '127.0.0.1' || url.pathname !== '/trama')
  throw Error('db:start es solo para la base local trama.')
const databaseDir = resolve('.data/pg')
mkdirSync('.data', { recursive: true })
const pg = new EmbeddedPostgres({
  databaseDir,
  user: url.username,
  password: decodeURIComponent(url.password),
  port: Number(url.port),
  persistent: true,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-h', '127.0.0.1'],
})
if (!existsSync(resolve(databaseDir, 'PG_VERSION'))) await pg.initialise()
await pg.start()
const client = pg.getPgClient('postgres', '127.0.0.1')
await client.connect()
const result = await client.query("SELECT 1 FROM pg_database WHERE datname = 'trama'")
await client.end()
if (!result.rowCount) await pg.createDatabase('trama')
console.log('Base de datos lista en 127.0.0.1:' + url.port)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    await pg.stop()
    process.exit(0)
  })
