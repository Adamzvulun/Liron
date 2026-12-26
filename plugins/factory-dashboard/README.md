# factory-dashboard

Show your five-hour and weekly limits, in a small panel beside the chat.

`/team-dashboard` opens it. Where a surface docks panes it also opens by itself once in each new chat, and stays closed once you close it; reloading or resuming the chat opens it again.

For each limit it shows the percent used, when it resets and how long ago it was read. A limit with no reading says so, and figures whose reading time isn’t known say that too. It runs no command, reads no file and contacts no address.

## Tests

`claude plugin test plugins/factory-dashboard` and `claude plugin validate plugins/factory-dashboard`. CI does not run them yet.
