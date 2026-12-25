# factory-dashboard

A small panel beside the chat, phone first. `/team-dashboard` opens it; where a surface docks panes it opens by itself.

It loads in every chat, so as installed it runs no command and reads no file. It shows the five-hour and weekly limits from the chat’s own readings: percent used, when each resets and when it was read.

Options, all empty by default:

- **Numbers command**: program and arguments, one per entry, printing a team’s numbers as JSON in the shape `hooks/shape.ts` checks. It runs every **Refresh every** minutes (5) and on the Refresh button, with no model call. A failed or malformed read keeps the last numbers.
- **Full dashboard address**: an https address, shown as “Open the full dashboard”.

## The command runs as you

Only a command you set yourself is run. Claude Code takes plugin options from your user settings, `--settings` or managed settings, never from a repository’s settings, and the command starts in the plugin’s own folder, so a relative path can’t reach a script in the repository a chat is in. Give full paths, and don’t point it at a file a repository you don’t trust can change.

## Tests

`claude plugin test plugins/factory-dashboard` and `claude plugin validate plugins/factory-dashboard`. CI does not run them yet.
