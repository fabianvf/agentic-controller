#!/bin/sh
# Record the demo film, cut it, and line the speaker notes up with it:
#   docs/slides/film/record.sh            the film, against a live cluster
#   docs/slides/film/record.sh selftest   the pipeline alone, no cluster
#
# Writes out/lightspeed-demo.mp4 and rewrites the film slide's notes in
# ../lightspeed-2026-12-08.md. The video is not committed; copy it next to the
# deck before rendering it with marp --html.
#
# Needs node and ffmpeg. The film also needs kubectl on the demo cluster
# (namespace $NS), gh, ant, and the env film.spec.ts lists; this sets the
# branches, and refreshes the token the proxy in token-proxy.yaml forwards.
set -eu
cd "$(dirname "$0")"
spec=${1:-film}
if [ "$spec" = film ]; then
  : "${NS:=konveyor-tackle}" "${REPO:=fabianvf/coolstore}"
  export KONVEYOR_URL="${KONVEYOR_URL:-http://localhost:18081}" AGENT="${AGENT:-lightspeed-plan-demo}" APP="${APP:-Coolstore}"
  # Fresh output branches per take: the harness pushes the plan to the first,
  # the second carries the hostile fixture (docs/demo-migration-notes.txt).
  take=$(date +%Y%m%d-%H%M)
  export PLAN_BRANCH=demo/lightspeed-plan-$take REJECT_BRANCH=demo/lightspeed-reject-$take
  for pair in "$PLAN_BRANCH demo/lightspeed-base" "$REJECT_BRANCH demo/lightspeed-rejection"; do
    set -- $pair
    sha=$(gh api "repos/$REPO/git/ref/heads/$2" --jq .object.sha)
    gh api "repos/$REPO/git/refs" -f ref="refs/heads/$1" -f sha="$sha" >/dev/null
  done
  # ant tokens last hours, a take well under one; refresh it anyway.
  ant auth print-credentials --access-token |
    kubectl -n "$NS" create secret generic film-anthropic-token --from-file=token=/dev/stdin --dry-run=client -o yaml |
    kubectl -n "$NS" apply -f - >/dev/null
fi
# Install once. A repeat `playwright install` can garbage-collect the browser
# it just fetched and then stall re-downloading it without a terminal.
if [ ! -d node_modules ]; then
  npm install --no-audit --no-fund
  npx playwright install chromium
fi
rm -rf out
npx playwright test -c playwright.config.ts "$spec.spec.ts"
video=$(find out/raw -name '*.webm' | head -1)
node edit.mjs "$video" out/lightspeed-demo.mp4 out/timings.json
if [ "$spec" = film ]; then
  node notes.mjs out/timings.json ../lightspeed-2026-12-08.md
  # Ready to present: the deck as HTML (the video only plays there, not in
  # PDF), with the film and the images it uses beside it.
  mkdir -p out/present
  cp out/lightspeed-demo.mp4 ../*.svg out/present/
  npx --yes @marp-team/marp-cli --html --theme ../konveyor-theme.css --allow-local-files \
    ../lightspeed-2026-12-08.md -o out/present/lightspeed-2026-12-08.html </dev/null
  echo "open out/present/lightspeed-2026-12-08.html, p for presenter view"
else
  node selftest-check.mjs out/timings.json
fi
