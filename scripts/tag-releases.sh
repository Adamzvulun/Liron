#!/usr/bin/env bash
# Tags every release on main at its release merge commit, then pushes the tags.
# Run by .github/workflows/release-tags.yml on each push to main (cloud sessions can't push tags).
# Add each new release here only if its package.json version was not bumped; otherwise CI tags it.
# Safe to re-run: a tag that already exists is skipped. Needs git's user.name and user.email set.
set -euo pipefail
tags=()
git fetch origin main --tags
while read -r tag sha; do
  if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then echo "skip $tag"; continue; fi
  git tag -a "$tag" "$sha" -m "Waymark $tag (notes: docs/process/releases/)"
  echo "tagged $tag"
  tags+=("refs/tags/$tag")
done <<'LIST'
v1.0.0 5f82dc946415e74fdf37362af520afb998f78e0b
v1.0.1 b17f796bb925b34dc2b87e387a6bfd1bc41d4bd2
v1.1.0 ccadcca2fa101e69c27bb14447071c8d351d2a22
v1.1.1 677f160ef7727701f4b437400479f5ffc942252a
v1.2.0 5e28966380bb86bf23e378a8524fecd471a02506
v1.2.1 2654397886210e7f5fe6788139bdc2885d27e834
v1.2.2 d7b122cb6e01a052ee36bd51d63b90df2ae5ca3e
v1.2.3 3f18b8546f5cf3a94f9aed40cd7bce6a3c4b81d7
v1.3.0 b52121b99f238070dea154bde6a9a715b4a29160
v1.3.1 6fd68dc1affcc4be20bffce97feccae3c56e5abe
v1.3.2 9df1c025c062a364d81d70ca58cfddbdbe3ccda1
v1.4.0 60fa8ec5f7ad6ef53c4c689248356d38c0b53160
v1.5.0 2ea1042da478b9c1441fd263ef9ef41cee78d1aa
v1.6.0 31ccd1960b3e95b1354393699918952c425419a2
v1.7.0 fe988c565a48c46d5bce810468485b98d9f4776d
v1.8.0 09a6ff5fd50c62934f7298eb4fc24ccdf7b3820c
v1.14.0 aef47a5aa494fbb10edb71f252b4e2bbcfc3f15b
v1.15.0 138e4675df18f78ce73e9027c38aa28bf62e6a79
LIST
# Push only the tags made here, never a stray local one.
if ((${#tags[@]})); then git push origin "${tags[@]}"; fi
