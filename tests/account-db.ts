import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import type { D1Database } from '@cloudflare/workers-types'

// Exercise the migration, triggers and D1 batches in real SQLite without
// starting a Worker. tests/account-net.ts also runs against Wrangler.
export function database(beforeSkins?: (sql: DatabaseSync) => void) {
  const sql = new DatabaseSync(':memory:')
  for (const name of ['0001_accounts.sql', '0002_account_admin.sql'])
    sql.exec(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'))
  beforeSkins?.(sql)
  for (const name of ['0003_weapon_skins.sql', '0004_parkour_finishes.sql', '0005_parkour_leaderboard.sql'])
    sql.exec(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'))
  function prepare(query: string) {
    const statement = sql.prepare(query)
    let args: (SQLInputValue | Record<string, SQLInputValue>)[] = []
    return {
      bind(...values: SQLInputValue[]) {
        args = /\?\d/.test(query) ? [Object.fromEntries(values.map((v, i) => [i + 1, v]))] : values
        return this
      },
      first() { return statement.get(...args as SQLInputValue[]) ?? null },
      all() { return { results: statement.all(...args as SQLInputValue[]) } },
      run() { return { results: statement.all(...args as SQLInputValue[]) } },
    }
  }
  function batch(items: ReturnType<typeof prepare>[]) {
    sql.exec('BEGIN')
    try {
      const result = items.map(s => s.run())
      sql.exec('COMMIT')
      return result
    } catch (error) {
      sql.exec('ROLLBACK')
      throw error
    }
  }
  return { sql, db: { prepare, batch } as unknown as D1Database }
}
