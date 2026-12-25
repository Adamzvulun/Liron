# factory-dashboard

A pane with a team's work, phone first. `/team-dashboard` opens it; where a surface docks panes it opens by itself.

- Numbers: the `command` option (program and arguments, one per entry) prints JSON; for a file use `cat` and the path. Empty runs `scripts/numbers.sh`, a stand-in printing `scripts/sample.json`, whose shape `hooks/shape.ts` checks. Read every `refreshMinutes` (5) and by the Refresh button; no model call.
- A failed or malformed read keeps the last numbers and says how old they are.
- Limits come from the session's own readings. Times are UTC.
- Tests: `claude plugin test <this folder>`.

The sample in `scripts/sample.json` is made up.
