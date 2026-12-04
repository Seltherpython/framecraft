#!/usr/bin/env bash
# check-slop.sh — guard against shipped "slop" in framecraft.
#
# PATTERN SCOPE (read this before changing a pattern):
#   1. Fake-data and placeholder patterns are scanned only in shipped source:
#      src/app src/components src/lib src/mcp public landing skill README.md
#      Tests, fixtures, docs/, scripts/ and dev config are deliberately excluded
#      because words like "mock" and "TODO" are legitimate there.
#   2. The forbidden-name rule (the render engine's product name, case-insensitive)
#      is scanned in user-facing surfaces: the same directories as above. It is
#      allowed in dev-only and legal surfaces: LICENSE*, NOTICE*, third_party/,
#      docs/, AGENTS.md, CLAUDE.md, .opencode/, .claude/, package.json dependency
#      entries, the in-app Legal/notices page, and the privacy policy's
#      third-party section. Import/require lines are ignored because a code token
#      in an import is not user-visible text.
#   3. Built output is scanned for user-visible occurrences in HTML/meta/title text.
#      Bundled dependency code tokens are not flagged; lines that look like
#      imports, requires or minified module code are filtered out.
#   4. The npm pack list (npm pack --dry-run --json) is scanned for user-visible
#      filenames under public/, landing/, skill/ and the README.
#   5. Fake-progress detection looks for setTimeout/setInterval within six lines
#      of progress/loading/percent/simulate wording, since delay-based progress
#      that is not tied to a real job event is the specific failure mode here.
#
# Exit code 0 = clean, 1 = at least one violation.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

failures=0
report() { printf '%s\n' "$*"; }
violation() { failures=$((failures + 1)); printf 'FAIL [%s] %s\n' "$1" "$2"; }

SHIPPED_DIRS="src/app src/components src/lib src/mcp public landing skill"
SHIPPED_FILES="README.md"
USER_DIRS="$SHIPPED_DIRS $SHIPPED_FILES"

existing_paths() {
  local out=""
  for p in "$@"; do [ -e "$p" ] && out="$out $p"; done
  printf '%s' "${out# }"
}

# ---------- 1. fake data and placeholder markers ----------
scan_simple() {
  local label="$1" pattern="$2" include="$3"; shift 3
  local paths; paths="$(existing_paths "$@")"
  [ -z "$paths" ] && return 0
  local hits
  # shellcheck disable=SC2086
  hits="$(grep -RInE -i --include="$include" "$pattern" $paths 2>/dev/null | head -40)"
  if [ -n "$hits" ]; then
    violation "$label" "matches found:"
    printf '%s\n' "$hits"
  fi
}

SHIPPED_PATHS="$(existing_paths $SHIPPED_DIRS $SHIPPED_FILES)"
if [ -n "$SHIPPED_PATHS" ]; then
  scan_simple "lorem" 'lorem[[:space:]]+(ipsum|dolor)' '*' $SHIPPED_DIRS $SHIPPED_FILES
  scan_simple "fake-data-marker" '\b(faker|fakerjs|fakedata|dummydata|sampledata|john[[:space:]]+doe)\b' '*' $SHIPPED_DIRS $SHIPPED_FILES
  scan_simple "placeholder" '\b(TODO|FIXME|placeholder)\b' '*' $SHIPPED_DIRS $SHIPPED_FILES
  scan_simple "fake-secret" '(your[-_ ]?(api[-_ ]?)?key|changeme|password123|secret123|dummy[-_ ]?key|fake[-_ ]?key|test[-_ ]?key|xxxx{4,})' '*' $SHIPPED_DIRS $SHIPPED_FILES
  scan_simple "hardcoded-key" '(api[_-]?key|access[_-]?token|secret|bearer)[[:space:]]*[:=][[:space:]]*["'"'"'][A-Za-z0-9_-]{16,}["'"'"']' '*' $SHIPPED_DIRS $SHIPPED_FILES
  scan_simple "mock-marked-data" '\b(mock(Data|User|Video|Project)|generateMock|createMock)\b' '*' $SHIPPED_DIRS $SHIPPED_FILES
fi

# ---------- 2. fake progress: timer near progress wording ----------
if [ -n "$SHIPPED_PATHS" ]; then
  fake_progress_hits=""
  # shellcheck disable=SC2086
  while IFS= read -r file; do
    awk '
      BEGIN { n=0 }
      {
        line=tolower($0)
        ctx=""
        for (i=0; i<n && i<6; i++) ctx=ctx " " tolower(buf[i])
        if ((line ~ /settimeout|setinterval/) && (ctx ~ /progress|loading|percent|simulate|fake/ || line ~ /progress|loading|percent|simulate|fake/)) {
          print FILENAME ":" FNR ":" $0
        }
        buf[n%6]=$0; n++
      }
    ' "$file" 2>/dev/null
  done < <(find $SHIPPED_DIRS $SHIPPED_FILES -type f 2>/dev/null) >> "$ROOT/.check-slop-progress.tmp"
  if [ -s "$ROOT/.check-slop-progress.tmp" ]; then
    fake_progress_hits="$(head -40 "$ROOT/.check-slop-progress.tmp")"
    violation "fake-progress" "timer near progress wording:"
    printf '%s\n' "$fake_progress_hits"
  fi
  rm -f "$ROOT/.check-slop-progress.tmp"
fi

# ---------- 3. forbidden name in user-facing surfaces ----------
FORBIDDEN='hyperframes'
is_allowed_file() {
  case "$1" in
    LICENSE*|NOTICE*|third_party/*|docs/*|AGENTS.md|CLAUDE.md|.opencode/*|.claude/*|package.json) return 0 ;;
    src/app/legal/*|src/app/privacy/*) return 0 ;;
    *) return 1 ;;
  esac
}
is_import_line() {
  printf '%s\n' "$1" | grep -qE 'import |require\(|from "|^[[:space:]]*[@*]|@[A-Za-z0-9_-]+/' && return 0
  return 1
}

USER_PATHS="$(existing_paths $USER_DIRS)"
if [ -n "$USER_PATHS" ]; then
  # shellcheck disable=SC2086
  while IFS= read -r hit; do
    [ -z "$hit" ] && continue
    file="${hit%%:*}"
    rest="${hit#*:}"
    lineno="${rest%%:*}"
    text="${rest#*:}"
    is_allowed_file "$file" && continue
    is_import_line "$text" && continue
    violation "forbidden-name" "$file:$lineno contains the render engine's product name in a user-facing surface"
  done < <(grep -RIni --exclude-dir=node_modules "$FORBIDDEN" $USER_PATHS 2>/dev/null | head -60)
fi

# package.json user-visible metadata must be neutral even though the dependency name is allowed.
if [ -f package.json ]; then
  hits="$(grep -nE '"(description|keywords|name)"' package.json | grep -i "$FORBIDDEN" || true)"
  [ -n "$hits" ] && { violation "forbidden-name" "package.json user-visible metadata:"; printf '%s\n' "$hits"; }
fi

# ---------- 4. built output: user-visible HTML text only ----------
for d in out dist .next; do
  [ -d "$d" ] || continue
  while IFS= read -r html; do
    hits="$(grep -ni "$FORBIDDEN" "$html" 2>/dev/null | grep -vE 'import |require\(|from "|from '\''|module|webpack' | head -20)"
    if [ -n "$hits" ]; then
      violation "forbidden-name-built" "$html contains the name in built text/metadata"
      printf '%s\n' "$hits"
    fi
  done < <(find "$d" -type f \( -name '*.html' -o -name '*.json' \) 2>/dev/null)
done

# ---------- 5. npm pack list ----------
if [ -f package.json ]; then
  pack_list="$(npm pack --dry-run --json --ignore-scripts 2>/dev/null | node -e '
    let s=""; process.stdin.on("data",d=>s+=d).on("end",()=>{
      try { const j=JSON.parse(s); const f=(j[0]&&j[0].files)||[]; console.log(f.map(x=>x.path).join("\n")); } catch(e) {}
    });' 2>/dev/null)"
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    case "$f" in
      public/*|landing/*|skill/*|README.md|install.md|llms.txt)
        case "$(printf '%s' "$f" | tr '[:upper:]' '[:lower:]')" in
          *"$FORBIDDEN"*) violation "forbidden-name-pack" "$f would ship a user-visible filename containing the render engine's product name" ;;
        esac ;;
    esac
  done <<< "$pack_list"
fi

if [ "$failures" -gt 0 ]; then
  report ""
  report "$failures slop check failure(s). Fix them and re-run: bash scripts/check-slop.sh"
  exit 1
fi

report "check-slop: clean (source scope, fake-progress, forbidden name, built output, pack list)."
exit 0
