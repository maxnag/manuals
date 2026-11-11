#!/bin/bash
set -eo pipefail

# ── Help ─────────────────────────────────────────────────────────────────────

usage() {
  echo ""
  echo "Usage: pnpm diagram <path/to/file-or-dir> [mode] [engine] [--all]"
  echo ""
  echo "Arguments:"
  echo "  path     File or directory to analyze (required)"
  echo "  mode     Output format: svg | mmd | html     (default: svg)"
  echo "  engine   Graphviz layout engine (svg and html): dot | fdp | neato"
  echo "             dot   — hierarchical, best for dependency graphs (default)"
  echo "             fdp   — force-directed, more spread out, organic feel"
  echo "             neato — spring model, good for smaller graphs"
  echo "  --all    Also show interfaces, enums, constants and @manuals/shared (hidden by default)"
  echo ""
  echo "Examples:"
  echo "  pnpm diagram apps/api/src html"
  echo "  pnpm diagram apps/api/src/modules/chat"
  echo "  pnpm diagram apps/web/src svg fdp"
  echo "  pnpm diagram apps/api/src/modules/chat/services/chat.service.ts mmd --all"
  echo ""
  echo "Output: docs/architecture/<name>[.all].<engine>.deps.<ext>"
  echo "Nodes link to phpstorm://open — click one in the SVG/HTML to open the file in PhpStorm."
  echo ""
}

# ── Arguments ────────────────────────────────────────────────────────────────

SHOW_ALL=0
POSITIONAL=()
for ARG in "$@"; do
  case "$ARG" in
    -h|--help) usage; exit 0 ;;
    --all)     SHOW_ALL=1 ;;
    --)        ;;
    *)         POSITIONAL+=("$ARG") ;;
  esac
done

INPUT="${POSITIONAL[0]}"
MODE="${POSITIONAL[1]:-svg}"
ENGINE="${POSITIONAL[2]:-dot}"

# ── Dependency checks ────────────────────────────────────────────────────────

if ! command -v node &> /dev/null; then
  echo "❌ node is not installed. Install from https://nodejs.org (>=24 required)"
  exit 1
fi

if ! pnpm exec depcruise --version &> /dev/null; then
  echo "❌ dependency-cruiser is not installed. Run: pnpm install"
  exit 1
fi

# ── Input validation ─────────────────────────────────────────────────────────

if [ -z "$INPUT" ]; then
  echo "❌ No path provided."
  usage
  exit 1
fi

INPUT="${INPUT%/}"

if [ ! -e "$INPUT" ]; then
  echo "❌ Path not found: $INPUT (paths are relative to the repository root)"
  exit 1
fi

if [ "$MODE" != "svg" ] && [ "$MODE" != "mmd" ] && [ "$MODE" != "html" ]; then
  echo "❌ Unknown mode: $MODE. Use svg, mmd, or html."
  usage
  exit 1
fi

if [ "$ENGINE" != "dot" ] && [ "$ENGINE" != "fdp" ] && [ "$ENGINE" != "neato" ]; then
  echo "❌ Unknown engine: $ENGINE. Use dot, fdp, or neato."
  usage
  exit 1
fi

if [ "$MODE" != "mmd" ] && ! command -v "$ENGINE" &> /dev/null; then
  echo "❌ '$ENGINE' (Graphviz CLI) is not installed — required for SVG and HTML modes."
  case "$(uname -s)" in
    Darwin) echo "   Install with: brew install graphviz" ;;
    Linux)  echo "   Install with: sudo apt install graphviz   # Debian/Ubuntu" ;;
    *)      echo "   See: https://graphviz.org/download/" ;;
  esac
  exit 1
fi

# ── tsconfig per workspace (absolute: a relative path breaks its "extends") ──

case "$INPUT" in
  apps/api*)        TS_CONFIG="$PWD/apps/api/tsconfig.json" ;;
  apps/web*)        TS_CONFIG="$PWD/apps/web/tsconfig.json" ;;
  packages/shared*) TS_CONFIG="$PWD/packages/shared/tsconfig.json" ;;
  *)                TS_CONFIG="$PWD/tsconfig.base.json" ;;
esac

# ── Generate diagram ─────────────────────────────────────────────────────────

if [ -d "$INPUT" ]; then
  PARENT=$(dirname "$INPUT")
  if [ "$PARENT" = "." ]; then
    BASENAME=$(basename "$INPUT")
  else
    BASENAME="$(basename "$PARENT")-$(basename "$INPUT")"
  fi
else
  BASENAME=$(basename "$INPUT")
  BASENAME="${BASENAME%.*}"
fi

if [ "$SHOW_ALL" = "1" ]; then
  BASENAME="${BASENAME}.all"
fi

OUTPUT_DIR="docs/architecture"
mkdir -p "$OUTPUT_DIR"

export DIAGRAM_ALL="$SHOW_ALL"
CRUISE=(pnpm exec depcruise --config .dependency-cruiser.diagram.cjs --ts-config "$TS_CONFIG" "$INPUT")
CLUSTER_FILL='s/\(subgraph "cluster_[^"]*" {\)/\1 style="filled"; fillcolor="#f0f0f0";/g'

if [ "$MODE" = "svg" ]; then
  OUTPUT="${OUTPUT_DIR}/${BASENAME}.${ENGINE}.deps.svg"
  "${CRUISE[@]}" --output-type dot | sed "$CLUSTER_FILL" | "$ENGINE" -T svg > "$OUTPUT"
elif [ "$MODE" = "html" ]; then
  OUTPUT="${OUTPUT_DIR}/${BASENAME}.${ENGINE}.deps.html"
  "${CRUISE[@]}" --output-type dot | sed "$CLUSTER_FILL" | "$ENGINE" -T svg \
    | pnpm exec depcruise-wrap-stream-in-html > "$OUTPUT"
else
  OUTPUT="${OUTPUT_DIR}/${BASENAME}.deps.mmd"
  "${CRUISE[@]}" --output-type mermaid > "$OUTPUT"
fi

echo "✅ Diagram saved → $OUTPUT"
