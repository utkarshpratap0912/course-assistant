import { Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg'

// NUMERIC (oid 1700) comes back as a string by default; years_exp is NUMERIC.
types.setTypeParser(1700, (v) => parseFloat(v))

const connectionString = process.env.DATABASE_URL
const isLocal = !connectionString || /@(localhost|127\.0\.0\.1)(:|\/)/.test(connectionString)

function createPool() {
  const p = new Pool({
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  })
  p.on('error', (err) => console.error('[db] idle client error', err))
  return p
}

// Reuse one pool across dev hot reloads instead of leaking a new one per reload.
const globalForPool = globalThis as unknown as { __pgPool?: Pool }
const pool = globalForPool.__pgPool ?? createPool()
if (process.env.NODE_ENV !== 'production') globalForPool.__pgPool = pool

export async function query<T extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params?: unknown[],
): Promise<QueryResult<T>> {
  return pool.query<T>(sql, params)
}

// All-or-nothing: any error rolls back every write made inside fn.
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}
