import { DatabaseSync } from 'node:sqlite'
import {readFileSync} from 'node:fs'
import type {Database, Statement} from '../src/edge/lobby.ts'

// Run the actual migration and compare-and-swap statements with in-memory SQLite.
export function database():Database{
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../drizzle/0000_goldwake.sql', import.meta.url),'utf8'))
  return {
    prepare(query:string):Statement{
      const s=db.prepare(query)
      let args:(number|string)[]=[]
      const stmt={
        bind(...params:unknown[]){args=params as (number|string)[];return stmt},
        async all<T>(){
          return {results:s.all(...args) as T[],meta:{}}
        },
        async run(){return {results:[],meta:{changes:Number(s.run(...args).changes)}}}
      }
      return stmt
    },
    async batch(list){return Promise.all(list.map(s=>s.all()))}
  }
}
