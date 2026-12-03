#!/bin/sh
# Install a git hook that rebuilds the slide manifests before every commit.
#
# Run once from the repository root:
#
#     ./courses/install-slide-hook.sh
#
# After that, dropping a .pptx or .pdf into a course's slides/ folder is
# enough — the deck list is regenerated automatically when you commit.

set -e

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$DIR/.." && pwd)
HOOKS_DIR="$ROOT/.git/hooks"

if [ ! -d "$ROOT/.git" ]; then
  echo "Not a git repository: $ROOT" >&2
  exit 1
fi

mkdir -p "$HOOKS_DIR"

HOOK="$HOOKS_DIR/pre-commit"

if [ -e "$HOOK" ] && ! grep -q 'refresh-slides.py' "$HOOK" 2>/dev/null; then
  echo "$HOOK already exists and is not the slide-manifest hook." >&2
  echo "Merge the two by hand, or remove the existing hook first." >&2
  exit 1
fi

cat > "$HOOK" <<'HOOK_EOF'
#!/bin/sh
# Rebuild the course slide manifests so newly added decks are listed.
# Managed by courses/install-slide-hook.sh — safe to edit.
#
# Git runs hooks with the working directory set to the hooks directory, and
# $0 is only the bare hook name, so the repository root comes from git
# itself rather than from the script path.
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
[ -n "$ROOT" ] || exit 0

if command -v python3 >/dev/null 2>&1; then
  python3 "$ROOT/courses/refresh-slides.py" >/dev/null || true
elif command -v python >/dev/null 2>&1; then
  python "$ROOT/courses/refresh-slides.py" >/dev/null || true
fi

# Stage the regenerated manifests so the new deck list is part of this commit.
# Only files git already tracks are staged — a manifest for a course that is
# not being committed yet stays untracked.
git add --update -- 'courses/*/slides/manifest.js' 'courses/*/slides/manifest.json' 2>/dev/null || true

exit 0
HOOK_EOF

chmod +x "$HOOK"

echo "Installed $HOOK"
echo "The slide manifests are now rebuilt automatically on every commit."
