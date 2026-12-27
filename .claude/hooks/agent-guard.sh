#!/usr/bin/env bash
# PreToolUse hook from .claude/settings.json: picks the write guard for the subagent that made the call.
# Agent-frontmatter hooks don't run in sessions without the workspace trust dialog (cloud, -p),
# but settings hooks do, and their input names the subagent in agent_type (docs/archive/HANDOFF.md, 208).
# Calls from the main session and other agents pass through.
script=$(dirname "$0")/write-only-under.sh
input=$(cat)
if ! agent=$(jq -r '.agent_type // empty' <<<"$input" 2>/dev/null); then
  # Unreadable call: fail closed if it might come from a subagent, otherwise leave it alone.
  if [[ "$input" == *agent_type* ]]; then
    echo "blocked: the agent guard couldn't read this tool call" >&2
    exit 2
  fi
  exit 0
fi
case "$agent" in
# The agents that only read are kept to files (--files-only).
reviewer) args=(.claude/agent-memory/reviewer --files-only --bash-read-only) ;;
researcher) args=(.claude/agent-memory/researcher --files-only) ;;
# Writes nothing and keeps nothing; reads our two repositories on GitHub too.
fact-checker) args=(none --files-only --bash-read-only --gh-reads) ;;
# Writes nothing; Bash stays open, because it computes its numbers itself.
judge) args=(none) ;;
# Bash stays open: it writes its one issue with `gh api -X PATCH`.
release-planner) args=(.claude/agent-memory/release-planner) ;;
*) exit 0 ;;
esac
# A hook that runs out of its own time blocks nothing, so the guard gets less, and only its yes passes.
timeout -k 1 8 "$script" "${args[@]}" <<<"$input"
case $? in
0) exit 0 ;;
124 | 137) echo "blocked: the guard ran out of time on this call; make it smaller" >&2 ;;
esac
exit 2
