#!/usr/bin/env bash
# Grava dist/ no branch "publicado". Roda sozinho no GitHub depois de cada PR aprovado.
set -euo pipefail
pasta=$(mktemp -d)
if git fetch --depth 1 origin publicado 2>/dev/null; then
  git worktree add --detach "$pasta" FETCH_HEAD
else
  git worktree add --detach "$pasta"
  git -C "$pasta" checkout --orphan publicado-novo
fi
git -C "$pasta" rm -rfq --ignore-unmatch .
cp -a dist/. "$pasta/"
cd "$pasta"
git add -A
if git diff --cached --quiet 2>/dev/null && git rev-parse -q --verify HEAD >/dev/null; then echo "Nada mudou."; exit 0; fi
git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -qm "Site gerado em $(date -u +%F)"
git push origin HEAD:refs/heads/publicado
