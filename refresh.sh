#!/bin/zsh
# Daily refresh, run by ~/Library/LaunchAgents/com.max.whatscomingsoon.plist at 5:17 AM.
# 1 run/day ≈ 30/month: ~125 keyless calls to TVmaze + Wikipedia and one git push.
# Nothing metered. If the Mac is asleep at 5:17, launchd runs it at the next wake.
# Off switch: launchctl bootout gui/$(id -u)/com.max.whatscomingsoon
set -e
cd "${0:A:h}"
export PATH=/usr/local/bin:/usr/bin:/bin
git pull -q --rebase
node check.mjs
node fetch.mjs
git add data/upcoming.json
if ! git diff --cached --quiet; then
  git commit -q -m "data: refresh $(date +%F)"
  git push -q
fi
echo "refreshed $(date)"
