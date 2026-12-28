// For a fake `gh` in sh that a script polls: `polled <file>` is `jq -r "$filter" <file>`.
export const POLLED = `# What a poll reads. jq is started only when the file or the filter differ from the last time, in
# shell built-ins: jq at each of hundreds of polls took much of a test's time.
slurp() {
  all=
  while IFS= read -r line || [ -n "$line" ]; do all="$all$line
"; done <"$1"
}
polled() {
  slurp "$1"
  now="$filter
$all"
  all=
  { slurp "$1.of"; } 2>/dev/null
  if [ "$all" != "$now
" ]; then
    # Forgotten first: after a jq that fails, an older input must not find an empty answer.
    : >"$1.of"
    jq -r "$filter" "$1" >"$1.kept" || return 1
    printf '%s\\n' "$now" >"$1.of"
  fi
  slurp "$1.kept"
  printf %s "$all"
}
`;
