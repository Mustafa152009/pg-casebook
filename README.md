# pg-casebook

Test PostgreSQL queries as different users from the command line. Describe the
role, simulated claims, query and expected result in JSON. Casebook loads SQL
fixtures once into [PGlite](https://pglite.dev/), then starts each case from a
fresh copy of that database in memory. No database URL, API key or Docker
daemon is needed.

A filtered read, a write that matches zero rows and a permission error are
three distinct outcomes. The included two-shop order example checks all three.

## Try the demo

From the project root with Node.js 22 or newer and npm installed, run

    npm ci --ignore-scripts
    npm run demo
    npm test

The demo prints nine case results and should end with `9/9 passed`. To see a
real failure, copy `examples/orders/suite.json` alongside the original, change the
first expected order ID from 1 to 2, and run the copy with the command below.

    node bin/casebook.js examples/orders/copy.json

To get one machine-readable report, run

    node bin/casebook.js --json examples/orders/suite.json

## Write a case

Place this suite beside the included [setup.sql](examples/orders/setup.sql).
It checks that the shop can change its own order. The fixture grants normal
table privileges to a non-owner role and uses a row security policy to restrict
which orders that role can see or change.

```json
{
  "setup": ["setup.sql"],
  "cases": [
    {
      "name": "Mark an Orchid order ready",
      "role": "shop_user",
      "claims": {"shop": "orchid"},
      "sql": "UPDATE orders SET state = $1 WHERE id = $2 RETURNING id, state",
      "params": ["ready", 1],
      "expect": {"rows": [{"id": 1, "state": "ready"}]}
    }
  ]
}
```

- List setup scripts in execution order. Paths are relative to the suite file.
  Create fixture roles, tables, grants, policies and fake data here. Finish all
  setup transactions before the last script ends.
- Give every case a unique name and an existing role with a simple lowercase
  identifier. Casebook refuses superuser and BYPASSRLS roles. Use a role that
  does not own the table, since owners can normally skip policies.
- Optional `claims` populate the PostgreSQL setting `request.jwt.claims` as JSON.
  The default is `{}`. These values simulate an application setting. No token
  is signed or validated. Provide your own SQL helpers if a migration needs them.
- Give each case one SQL statement. Supply optional parameters in an array.
  Use a deterministic ORDER BY for multiple rows and unique column labels.
  Cast unusually large integers or exact decimals to text when precision matters.

Choose exactly one assertion.

| Assertion | What it checks |
| --- | --- |
| `{"rows":[]}` | Exact ordered result rows after JSON serialization. The statement must return columns. |
| `{"affected":0}` | Count reported by an INSERT, UPDATE, DELETE or MERGE. |
| `{"error":"42501"}` | Exact SQLSTATE from the case statement. Setup errors cannot satisfy it. |

Pair denied operations with successful ones. For example, both a missing
grant and a row policy violation can produce 42501. The demo includes a
successful insert by the same role to help distinguish those causes.

## Automation

Exit 0 means all cases passed. Exit 1 means one or more cases failed. Exit 2
means the command, suite or shared setup failed. With `--json`, completed runs
write `total`, `passed`, `failed` and an ordered `results` array to stdout.
Each item contains `name`, `ok` and `reason`. Fatal errors go to stderr.
See the [test workflow](.github/workflows/test.yml).

## Scope and limits

- Run trusted local fixtures only. Setup runs with database administrator
  privileges and can reference local SQL files. Treat suite files like code.
  Use synthetic data. Error messages can contain values from your queries.
- This tests SQL behavior inside a single embedded Postgres instance per case.
  Hosted auth, HTTP endpoints, network permissions, concurrency and some
  extensions require separate integration tests. No connection is made to a
  hosted Supabase project.
- Snapshot copies isolate writes, session settings and sequence advances. Each
  case incurs startup time. Keep fixtures small and prefer focused suites.
- For policy semantics see [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).
  For engine coverage see the [PGlite API](https://pglite.dev/docs/api).

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md). Code is available under the [MIT license](LICENSE).
