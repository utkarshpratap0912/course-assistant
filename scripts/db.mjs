// Usage: npm run db:setup   (create tables + seed)
//        npm run db:reset   (drop everything, then create + seed)
//        npm run db:empty   (drop everything, create tables + program catalog, no seed contacts)
import { readFile } from 'node:fs/promises'
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set (put it in .env.local)')
  process.exit(1)
}

const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(url)
const client = new pg.Client({ connectionString: url, ssl: isLocal ? false : { rejectUnauthorized: false } })
const dir = new URL('.', import.meta.url)

await client.connect()
try {
  if (process.argv.includes('--reset')) {
    await client.query('DROP TABLE IF EXISTS bot_decisions, tickets, leads, messages, conversations, contacts, programs CASCADE')
    await client.query('DROP SEQUENCE IF EXISTS ticket_no_seq')
    console.log('Dropped all tables')
  }
  await client.query(await readFile(new URL('schema.sql', dir), 'utf8'))
  console.log('Schema applied')
  // The program catalog is reference data the bot needs, so it loads even with --empty.
  await client.query(await readFile(new URL('programs.sql', dir), 'utf8'))
  console.log('Program catalog loaded')
  if (process.argv.includes('--empty')) {
    console.log('Skipped seed data (empty database)')
  } else {
    await client.query(await readFile(new URL('seed.sql', dir), 'utf8'))
    console.log('Seed data loaded')
  }
} finally {
  await client.end()
}
