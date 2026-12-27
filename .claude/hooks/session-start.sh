#!/usr/bin/env bash
# SessionStart hook: rebuilds the tools a fresh cloud container lacks (graphify, its git hooks,
# the code graph) and prints one status line. Idempotent and fast when all is in place. A failed
# step logs and the rest go on: this hook never fails the session.
# Registered in .claude/settings.json. Remove both to uninstall (see docs/process/RUNNING.md).

GRAPHIFY_SPEC='graphifyy[sql]==0.9.108' # pinned: two weeks old or more (ADR 0030)
GRAPHIFY_VERSION='0.9.108'
# The repo root from this script's real path, not $CLAUDE_PROJECT_DIR, which may not be the clone
# (a safeguard; a session that started before the clone runs no hook at all, 2026-12-13).
ROOT="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)"
LOG="$ROOT/graphify-out/session-start.log"
cd "$ROOT" || exit 0

# What `asks.sh claim` marked this chat as: work, front-desk, dispatcher or nothing yet.
role=$(cat "$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)/waymark-session/role" 2>/dev/null)

# a0. Compactions of this session, counted for keep-going.sh: at 2 it is time for a fresh one. Not
# for the front desk, which clears itself (clear-itself.sh leaves a mark when it did).
# The hook's input is on stdin; never wait for one that isn't there.
# A helper's compaction has the chat's session_id and an agent_id: not the chat's own, so not counted.
input=''
[ -t 0 ] || input=$(timeout 2 cat)
source=$(jq -r 'select((.agent_id // "") == "") | .source // empty' <<<"$input" 2>/dev/null)
if [ "$source" = compact ]; then
  id=$(jq -r '.session_id // empty' <<<"$input")
  id=${id//[^A-Za-z0-9_-]/}
  if [ -n "$id" ] && common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) &&
    mkdir -p "$common/waymark-session"; then
    count=$(cat "$common/waymark-session/compactions-$id" 2>/dev/null)
    [[ $count =~ ^[0-9]+$ ]] || count=0
    echo $((count + 1)) >"$common/waymark-session/compactions-$id"
    # The next filling is held for In flight again (keep-going.sh).
    rm -f "${common:?}/waymark-session/flight-${id:?}"
    limit=2 move='move to a fresh session'
    replace='replace yourself (skill `run-asks`, *Replace the front desk or the dispatcher*)'
    [ "$role" != dispatcher ] || move=$replace
    [ "$role" = front-desk ] || [ $((count + 1)) -lt "$limit" ] ||
      echo "Compacted $((count + 1)) times: once the step in hand is done, $move."
    # Removed as it is read: it speaks for one compaction.
    mark="$common/waymark-session/cleared-$id"
    ! rm "${mark:?}" 2>/dev/null ||
      echo 'This chat was cleared on purpose: go on from *In flight* in `now.md` (the memory, printed here; read that file in full if it is cut here) and from the summary’s second line. Each of the first three clearings is tested before anything that can’t be undone (skill `run-asks`, *The front desk’s memory*); `now.md` notes `Clearing <n> of 3 tested` for each one done. Don’t replace yourself.'
  fi
fi

# a1. Ponytail comes from Adam's claude.ai account (synced); a repo can't load a plugin mid-session.
# A fresh container may sync it only while this hook runs, so it looks here, to leave room for the
# rules, and again at the end, to print them only if the plugin (which prints its own) is still not there.
has_plugin() {
  ls "$HOME"/.claude/plugins/synced/*/ponytail >/dev/null 2>&1 ||
    grep -qs '"ponytail@' "$HOME/.claude/plugins/installed_plugins.json"
}
if has_plugin; then
  ponytail=on
elif [ -f .claude/skills/ponytail/SKILL.md ]; then
  # No plugin (e.g. a session started by another session): the repo's copy of its skills
  # loads anyway, and its rules go into this session's context (printed at the end), as the plugin's own hook does.
  ponytail="on (from the repo; the plugin isn't loaded)"
  rules="PONYTAIL MODE ACTIVE — level: full (from .claude/skills/ponytail)
$(sed '1,/^---$/{/^---$/!d};1,/^---$/d' .claude/skills/ponytail/SKILL.md)"
else
  ponytail="OFF (add it at claude.ai/customize/plugins, then start a new session)"
fi

# a2. Where there is a memory (scripts/memory.sh), every start of a chat prints it. Elsewhere, after
# a compaction or a /clear the chat has only its summary, or nothing: print what GitHub says of its
# own work. The dispatcher gets that even with a memory, which it only reads: its own `Next` is what
# it needs then. Before the slow steps, which neither needs.
# Claude Code keeps only a preview of output over 10,000 characters, so these get what the rules
# (if printed at the end) leave, less 800 for the other lines.
room=$((9200 - ${#rules}))
[ "$room" -le 9000 ] || room=9000
after=''
case $source in compact | clear) after=1 ;; esac
memory=''
[ -z "$source" ] || memory=$(bash "$ROOT/scripts/memory.sh" dir 2>/dev/null) || memory=''
if [ -n "$memory" ] && { [ "$role" != dispatcher ] || [ -z "$after" ]; }; then
  bash "$ROOT/scripts/memory.sh" show "$room" ||
    echo "The memory can’t be shown: read now.md and decisions.md in $memory before you go on."
elif [ -n "$after" ]; then
  [ -z "$memory" ] || echo 'The front desk’s memory isn’t printed here: `scripts/memory.sh show 9000` shows it.'
  ASKS_TIMEOUT=${ASKS_TIMEOUT:-4} bash "$ROOT/scripts/asks.sh" facts "$room" ||
    echo "Facts from GitHub: can’t be read now. Check your summary against your ask or part issue before you go on."
fi

mkdir -p graphify-out
: >"$LOG"
step() { echo "[$(date +%T)] $*" >>"$LOG"; }
fail() { echo "session-start: $*" >&2; step "FAILED: $*"; }

export PATH="$HOME/.local/bin:$PATH"
if [ -n "$CLAUDE_ENV_FILE" ] && ! grep -qs 'HOME/.local/bin' "$CLAUDE_ENV_FILE"; then
  echo 'export PATH="$HOME/.local/bin:$PATH"' >>"$CLAUDE_ENV_FILE"
fi

# a. uv. Its standalone installer downloads from GitHub releases, which the cloud proxy may
# refuse; PyPI is allowed, so pip is the fallback.
if ! command -v uv >/dev/null 2>&1; then
  step "installing uv"
  { curl -LsSf https://astral.sh/uv/install.sh | sh >>"$LOG" 2>&1 && command -v uv >/dev/null; } ||
    python3 -m pip install --user --quiet uv >>"$LOG" 2>&1 ||
    fail "uv could not be installed (see $LOG)"
fi

# b. graphify, at the pinned version.
have=$(graphify --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
if [ "$have" != "$GRAPHIFY_VERSION" ] && command -v uv >/dev/null 2>&1; then
  step "installing $GRAPHIFY_SPEC (had: ${have:-none})"
  uv tool install --force "$GRAPHIFY_SPEC" >>"$LOG" 2>&1 || fail "graphify install failed (see $LOG)"
fi

if command -v graphify >/dev/null 2>&1; then
  # c. Git hooks live in .git/hooks, which a fresh clone lacks.
  graphify hook status 2>/dev/null | grep -qi 'not installed' && {
    step "installing graphify git hooks"
    graphify hook install >>"$LOG" 2>&1 || fail "graphify hook install failed"
  }
  # graphify's PreToolUse hooks in settings.json call bare `graphify`, found on PATH, so a
  # new install location needs no refresh. Re-register them only if they've gone missing.
  grep -q 'hook-guard' .claude/settings.json || {
    step "re-registering graphify's project hooks"
    graphify install --project --platform claude >>"$LOG" 2>&1 || fail "graphify install --project failed"
  }

  # d. The graph: a quick update if one exists, else a code-only build (about 10 s here).
  # In the background if it runs past 60 s, so the session never waits long.
  if [ -f graphify-out/graph.json ]; then build=(graphify update .); else build=(graphify extract . --code-only); fi
  step "${build[*]}"
  # setsid: a build still running when this hook exits keeps going in its own session.
  setsid bash -c '"$@" && graphify cluster-only . --no-viz --no-label && date -u +%FT%TZ >graphify-out/.built_at' \
    _ "${build[@]}" >>"$LOG" 2>&1 </dev/null &
  pid=$!
  for _ in $(seq 60); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  if kill -0 "$pid" 2>/dev/null; then graph_note="still building in the background"
  elif ! wait "$pid"; then fail "${build[*]} failed (see $LOG)"; graph_note="build FAILED"; fi
else
  fail "graphify is not on PATH"
fi

# f. One status line.
gv=$(graphify --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
if [ -n "$graph_note" ]; then fresh="$graph_note"
elif [ -f graphify-out/.built_at ]; then fresh="updated $(cat graphify-out/.built_at)"
else fresh="missing"; fi
# What Adam asked for and isn't finished (GitHub issues labeled `ask`; one call, with a timeout).
asks=$(bash "$ROOT/scripts/asks.sh" line 2>>"$LOG") || asks="asks: unreadable"
acw=$(grep -oE '"autoCompactWindow": *[0-9]+' .claude/settings.json | grep -oE '[0-9]+$')
# shortcut: a plugin that arrives after this look is still printed twice; waiting for it would slow every start.
if [ -n "$rules" ] && has_plugin; then ponytail=on rules=''; fi
[ -z "$rules" ] || printf '%s\n' "$rules"
echo "Session setup: graphify ${gv:-missing} · graph ${fresh} · ponytail ${ponytail} · ${asks} · autoCompactWindow ${acw:-unset}${CLAUDE_CODE_AUTO_COMPACT_WINDOW:+ (env override ${CLAUDE_CODE_AUTO_COMPACT_WINDOW}!)}"
exit 0
