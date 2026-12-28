import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { validate } from '../src/run.js'

const base = { name: 'basic', role: 'tester', sql: 'SELECT 1 AS n', expect: { rows: [{n: 1}] } }
const suite = cases => ({ setup: ['setup.sql'], cases })
function invoke(...args) {
  const p = spawnSync(process.execPath, [resolve('bin/casebook.js'), ...args],
    { cwd: tmpdir(), encoding: 'utf8', timeout: 180000 })
  if (p.error) throw p.error
  assert.equal(p.signal, null, p.stderr.slice(-500))
  return p
}

for (const [desc, data, re] of [
  ['empty suite', suite([]), /empty/],
  ['duplicate test names', suite([base, base]), /duplicate/],
  ['role syntax', suite([{ ...base, role: 'a"b' }]), /role/],
  ['misspelled option', suite([{ ...base, clams: {} }]), /unknown field/],
  ['invalid claims', suite([{ ...base, claims: [] }]), /claims/],
  ['ambiguous assertion', suite([{ ...base, expect: { rows: [], affected: 0 } }]), /exactly one/],
  ['invalid SQLSTATE', suite([{ ...base, expect: { error: '00000' } }]), /SQLSTATE/],
  ['negative count', suite([{ ...base, expect: { affected: -1 } }]), /count/],
  ['missing SQL file list', { cases: [base] }, /setup/]
]) test('rejects ' + desc, () => assert.throws(() => validate(data), re))

test('CLI returns 2 and structured stderr for missing arguments', () => {
  const p = invoke('--json')
  assert.equal(p.status, 2)
  assert.match(JSON.parse(p.stderr).error, /Usage/)
})

test('orders demo works from outside the project', () => {
  const p = invoke('--json', resolve('examples/orders/suite.json'))
  assert.equal(p.status, 0, p.stderr + p.stdout)
  const report = JSON.parse(p.stdout)
  assert.equal(report.total, 9)
  assert.equal(report.passed, report.total)
  assert.equal(report.failed, 0)
  assert.ok(report.results.every(r => r.ok && r.reason === null))
})

test('failure reporting, SQLSTATE matching and isolated sequences', t => {
  const dir = mkdtempSync(join(tmpdir(), 'casebook-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'setup.sql'), [
    'CREATE ROLE tester NOLOGIN; CREATE ROLE privileged BYPASSRLS;',
    'CREATE SEQUENCE serial_no; GRANT USAGE ON SEQUENCE serial_no TO tester;',
    'CREATE TABLE numbers (n int); GRANT INSERT ON numbers TO tester;'
  ].join('\n'))
  const next = "SELECT nextval('serial_no')::int AS n"
  const cases = [
    { sql: next },
    { sql: next },
    { sql: 'INSERT INTO numbers VALUES (1)', expect: { affected: 1 } },
    { sql: 'SELECT 1/0', expect: { error: '22012' } },
    { sql: 'SELECT 1/0', expect: { error: '42501' } },
    { expect: { error: '42501' } },
    { expect: { rows: [{ n: 2 }] } },
    { sql: 'INSERT INTO numbers VALUES (1)', expect: { affected: 0 } },
    { role: 'missing_role', expect: { error: '42704' } },
    { role: 'privileged' },
    { expect: { affected: 0 } },
    { sql: 'INSERT INTO numbers VALUES (2)', expect: { rows: [] } },
    {}
  ].map((c, i) => ({ ...base, ...c, name: 'check ' + i }))
  const file = join(dir, 'suite.json')
  writeFileSync(file, JSON.stringify(suite(cases)))
  const p = invoke(file, '--json')
  assert.equal(p.status, 1, p.stderr + p.stdout)
  const report = JSON.parse(p.stdout)
  assert.deepEqual(report.results.map(r => r.ok),
    [true, true, true, true, false, false, false, false, false, false, false, false, true])
  assert.equal(report.failed, 8)
  assert.match(report.results[4].reason, /22012/)
  assert.match(report.results[8].reason, /unknown role/)
  assert.match(report.results[9].reason, /bypass/)
  writeFileSync(join(dir, 'setup.sql'), 'CREATE TABL broken;')
  const broken = invoke(file)
  assert.equal(broken.status, 2)
  assert.match(broken.stderr, /setup.sql/)
})
