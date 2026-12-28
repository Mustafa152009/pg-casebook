import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { PGlite } from '@electric-sql/pglite'

const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const string = x => typeof x === 'string' && x.trim().length > 0
const check = (ok, message) => { if (!ok) throw new Error(message) }

function fields(value, allowed, where) {
  check(object(value), where + ' must be an object')
  for (const key of Object.keys(value)) {
    check(allowed.includes(key), where + ': unknown field ' + key)
  }
}

export function validate(suite) {
  fields(suite, ['setup', 'cases'], 'suite')
  check(Array.isArray(suite.setup) && suite.setup.length && suite.setup.every(string),
    'setup must list at least one SQL file')
  check(Array.isArray(suite.cases) && suite.cases.length, 'cases cannot be empty')
  const names = new Set()
  for (const [index, c] of suite.cases.entries()) {
    const at = 'case ' + (index + 1)
    fields(c, ['name', 'role', 'claims', 'sql', 'params', 'expect'], at)
    check(string(c.name) && !names.has(c.name), at + ': missing or duplicate name')
    names.add(c.name)
    check(typeof c.role === 'string' && /^[a-z_][a-z0-9_]{0,62}$/.test(c.role),
      at + ': use a lowercase PostgreSQL role name')
    check(string(c.sql), at + ': missing SQL')
    if ('params' in c) check(Array.isArray(c.params), at + ': params must be an array')
    if ('claims' in c) check(object(c.claims), at + ': claims must be an object')
    fields(c.expect, ['rows', 'affected', 'error'], at + ' expect')
    const e = c.expect
    check(Object.keys(e).length === 1, at + ': choose exactly one expectation')
    if ('rows' in e) check(Array.isArray(e.rows) && e.rows.every(object), at + ': expected row objects')
    if ('affected' in e) check(Number.isSafeInteger(e.affected) && e.affected >= 0,
      at + ': invalid affected count')
    if ('error' in e) check(typeof e.error === 'string' && /^[0-9A-Z]{5}$/.test(e.error)
      && !e.error.startsWith('00'), at + ': expected a five-character error SQLSTATE')
  }
  return suite
}

async function snapshot(filename, files) {
  const db = new PGlite()
  try {
    for (const file of files) {
      const sql = await readFile(resolve(dirname(filename), file), 'utf8')
      try { await db.exec(sql) }
      catch (err) { throw new Error(file + ': ' + err.message, { cause: err }) }
    }
    return await db.dumpDataDir('none')
  } finally { await db.close() }
}

function compare(expect, result) {
  if ('error' in expect) return 'expected SQLSTATE ' + expect.error + ', statement succeeded'
  if ('affected' in expect) {
    if (!['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(result.command))
      return 'affected requires a data modification statement'
    if (result.affectedRows !== expect.affected)
      return 'expected ' + expect.affected + ' affected, got ' + result.affectedRows
  } else {
    if (!result.fields?.length) return 'rows requires a query that returns columns'
    // Compare the JSON representation of dates and other serialized types.
    const rows = JSON.parse(JSON.stringify(result.rows))
    if (!isDeepStrictEqual(expect.rows, rows)) {
      const i = rows.findIndex((row, n) => !isDeepStrictEqual(row, expect.rows[n]))
      return 'row ' + ((i < 0 ? rows.length : i) + 1) + ' differs (expected ' +
        expect.rows.length + ' rows, got ' + rows.length + ')'
    }
  }
  return null
}

async function runCase(seed, c) {
  const db = new PGlite({ loadDataDir: seed })
  try {
    // A missing role or a bad fixture must never satisfy an expected query error.
    const info = await db.query(
      'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1', [c.role])
    const role = info.rows[0]
    check(role, 'unknown role ' + c.role)
    check(!role.rolsuper && !role.rolbypassrls, 'role can bypass row security')
    await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify(c.claims ?? {})])
    await db.exec('SET ROLE "' + c.role + '"')
    const who = await db.query('SELECT current_user AS active')
    check(who.rows[0].active === c.role, 'role switch failed')
    let result
    try { result = await db.query(c.sql, c.params ?? []) }
    catch (err) {
      if (c.expect.error && err.code === c.expect.error) return null
      return 'unexpected ' + (err.code ?? 'error') + ': ' + err.message
    }
    return compare(c.expect, result)
  } catch (err) { return 'case setup or comparison failed: ' + err.message }
  finally { await db.close() }
}

export async function run(filename) {
  const suite = validate(JSON.parse(await readFile(filename, 'utf8')))
  const seed = await snapshot(filename, suite.setup)
  const results = []
  for (const c of suite.cases) {
    const reason = await runCase(seed, c)
    results.push({ name: c.name, ok: reason === null, reason })
  }
  const failed = results.filter(item => !item.ok).length
  return { total: results.length, passed: results.length - failed, failed, results }
}
