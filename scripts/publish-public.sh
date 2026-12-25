#!/usr/bin/env bash
# Copies the code on `main` to the public, MIT-licensed repository
# github.com/alecwhiting-sudo/langbrain-public as one new commit.
#
#   scripts/publish-public.sh          prepare and check only; shows what would change
#   scripts/publish-public.sh --push   also commit and push to the public repository
#
# This private repository stays the source of truth: Vercel deploys from it and the nightly backup writes here.
# The public copy is the same code, minus Alec's own material, so the script:
#   - leaves out everything in context/ except context/README.md (word lists, exports, notes);
#   - never copies git history or the backups branch;
#   - makes the backup workflow manual-only (it commits the database to a branch anyone could read);
#   - commits as GitHub's private no-reply address, never a personal email;
#   - stops if anything looks like a secret or personal data.
set -euo pipefail

PUBLIC_REPO="alecwhiting-sudo/langbrain-public"
AUTHOR_NAME="alecwhiting-sudo"
AUTHOR_EMAIL="230895747+alecwhiting-sudo@users.noreply.github.com"

root="$(git rev-parse --show-toplevel)"
cd "$root"
if [ -n "$(git status --porcelain)" ]; then
  echo "Commit or discard local changes first: the public copy is made from main as committed." >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
gh repo clone "$PUBLIC_REPO" "$work/public" -- -q
src="$work/src"
mkdir -p "$src"
git archive main | tar -x -C "$src"

# Alec's own material stays private.
find "$src/context" -mindepth 1 ! -name README.md -exec rm -rf {} +

# Backups: manual-only in the public copy.
python3 - "$src/.github/workflows/backup.yml" <<'EOF'
import sys
p = sys.argv[1]
s = open(p).read()
old = """on:
  schedule:
    - cron: "17 3 * * *"
  workflow_dispatch:"""
new = """# In this public copy it runs only when started by hand (Actions → Nightly backup → Run workflow),
# because it commits your database to a branch anyone can read. Use it in a private repository,
# and add the schedule back there:
#   schedule:
#     - cron: "17 3 * * *"
on:
  workflow_dispatch:"""
if old not in s:
    sys.exit("backup.yml no longer has the expected schedule block: update publish-public.sh")
open(p, "w").write(s.replace(old, new))
EOF

# Safety checks on what would be published.
fail=0
if grep -rInE '(postgres(ql)?://[^ "`$]*:[^ "`$@]*@|npg_[A-Za-z0-9]{8,}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|LANGBRAIN_TOKEN *= *[^ $"`]{6,}|[a-f0-9]{48,}|@(gmail|googlemail)\.com)' \
     "$src" --exclude=package-lock.json --exclude=publish-public.sh; then
  echo "Stopped: the lines above look like a secret or personal data." >&2; fail=1
fi
if [ "$(ls -A "$src/context")" != "README.md" ]; then
  echo "Stopped: context/ should hold only README.md in the public copy." >&2; fail=1
fi
[ -f "$src/LICENSE" ] || { echo "Stopped: LICENSE is missing." >&2; fail=1; }
[ "$fail" = 0 ] || exit 1

# Replace the public repository's files with the new copy, keeping its history.
find "$work/public" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R "$src/." "$work/public/"
cd "$work/public"
git add -A
if git diff --cached --quiet; then echo "The public copy is already up to date."; exit 0; fi
git diff --cached --stat

if [ "${1:-}" != "--push" ]; then
  echo "Checked. Nothing was pushed. Run again with --push to publish."
  exit 0
fi
msg="$(cd "$root" && git log -1 --format=%s main)"
git -c user.name="$AUTHOR_NAME" -c user.email="$AUTHOR_EMAIL" commit -q -m "Update from the private repository: $msg"
git push -q origin main
echo "Published to https://github.com/$PUBLIC_REPO"
