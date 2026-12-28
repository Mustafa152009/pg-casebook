# Contributing to pg-casebook

Start with Node.js 22 or newer. Run `npm ci --ignore-scripts`, `npm run demo`
and `npm test` before making a change.

For a bug report, include your Node version, operating system, a minimal
fictional SQL fixture, one JSON case and the expected and actual outcomes.
Remove connection strings, personal data, customer names and access tokens.

For a pull request, describe the behavior you changed, add a regression test,
and run the demo and tests again. Update the README if the suite format or
exit codes change. Keep example data small enough to run in memory.

Useful first contributions include a date serialization example, a fixture
that demonstrates separate setup and seed files, or clearer input errors.
Discuss larger changes before starting. Please keep changes focused and avoid
submitting generated bulk edits.
