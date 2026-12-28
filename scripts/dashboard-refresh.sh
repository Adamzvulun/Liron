#!/usr/bin/env bash
# Refreshes the owner's private dashboard page, from the chat that looks after it (#1506).
# <page> is the downloaded page: index.html and source/ (data.json, extra.json, rows.json,
# template.txt, build.txt, check.txt, fake.txt, sample.json). It is private: a path in a git worktree that git
# doesn't ignore is refused, and GitHub is only read.
#
#   dashboard-refresh.sh which <page> [--transcript <file>]
#     After a list_sessions call: the summary's age, then the ids to get_session, one a line, among
#     them an open chat the list no longer reaches, unseen as long as it had stood still when last
#     seen (a day at least). A note asks for a longer list only when the list doesn't reach back to
#     when the page was built.
#   dashboard-refresh.sh run <page> [--words <words.json>] [--transcript <file>]
#     After those calls: gathers, builds, runs the page's own check, then puts the new files in place
#     and lists the files to publish, and those of the page to remove. A hard failure exits 1 and leaves
#     <page> as it was. A chat that got no answer marks the page as not read only if it is listed or on
#     the page; the others are counted on a line of their own.
#     It also works out the workflow's scorecard for the last whole UTC day (scorecard.py, which runs
#     why-lost.ts once a day); what it couldn't read is said and tried again, and stops nothing.
#
# words.json, each key optional: summary {done, now, stuck, next, you}; names, waitingWords,
# issueTitles, issueKinds {number: text}; doing {chat id: text}; waitingExtra [{title, question, url}];
# judges "the blind judges' last verdict in one line", kept until the next.
# The transcript is this project's newest one (run it from the chat's own directory) or --transcript.
exec python3 -I "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/dashboard-refresh/main.py" "$@"
