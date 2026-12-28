#!/usr/bin/env node
import { run } from '../src/run.js'

const args = process.argv.slice(2)
const usage = 'Usage: node bin/casebook.js [--json] path/to/suite.json'
const json = args.includes('--json')
const paths = args.filter(x => x !== '--json')
if (args.includes('--help')) console.log(usage)
else {
  try {
    if (paths.length !== 1 || paths[0].startsWith('-') || args.length > 1 + Number(json))
      throw new Error(usage)
    const summary = await run(paths[0])
    if (json) console.log(JSON.stringify(summary))
    else {
      for (const item of summary.results) {
        console.log((item.ok ? 'PASS  ' : 'FAIL  ') + item.name)
        if (item.reason) console.log('      ' + item.reason)
      }
      console.log(summary.passed + '/' + summary.total + ' passed')
    }
    process.exitCode = summary.failed ? 1 : 0
  } catch (err) {
    console.error(json ? JSON.stringify({ error: err.message }) : err.message)
    process.exitCode = 2
  }
}
