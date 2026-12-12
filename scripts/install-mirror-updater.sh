#!/usr/bin/env bash
# Installs the mirror updater (scripts/update-mirrors.sh) as a user LaunchAgent on the owner's Mac: every 60 s it fast-forwards the shared checkouts to origin and rebuilds the dev servers when Bloom or an
# app moved. Run once, from the Bloom shared checkout:
#
#   bash ~/Developer/OxyHQ/Bloom/scripts/install-mirror-updater.sh              install (or reinstall) and start it
#   bash ~/Developer/OxyHQ/Bloom/scripts/install-mirror-updater.sh --uninstall  stop and remove it
#
# The agent is ~/Library/LaunchAgents/so.oxy.mirrors.plist, its log ~/Library/Logs/oxy-mirrors.log. It runs the script of the
# Bloom shared checkout (the mirror it keeps current), never a worktree's.
set -euo pipefail
label=so.oxy.mirrors
plist="${HOME}/Library/LaunchAgents/${label}.plist"
log="${HOME}/Library/Logs/oxy-mirrors.log"
domain="gui/$(id -u)"
here="$(cd "$(dirname "$0")/.." && pwd)"
bloom="$(cd "$(git -C "${here}" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)"

launchctl bootout "${domain}/${label}" 2>/dev/null || true
if [ "${1:-}" = --uninstall ]; then
  rm -f "${plist}"
  echo "install-mirror-updater: removed ${label}."
  exit 0
fi

mkdir -p "$(dirname "${plist}")" "$(dirname "${log}")"
cat >"${plist}" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${bloom}/scripts/update-mirrors.sh</string>
  </array>
  <key>StartInterval</key><integer>60</integer>
  <key>RunAtLoad</key><true/>
  <!-- The dev servers rebuild-shared-binary.sh starts must outlive this run (launchd kills a finished job's process group
       otherwise), and run at normal priority: the updater lowers its own work instead (nice 10 on git and cargo). -->
  <key>AbandonProcessGroup</key><true/>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${HOME}/.cargo/bin:${HOME}/.bun/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>LC_ALL</key><string>en_US.UTF-8</string>
  </dict>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}</string>
</dict>
</plist>
PLIST
plutil -lint "${plist}" >/dev/null
launchctl bootstrap "${domain}" "${plist}"
echo "install-mirror-updater: ${label} runs ${bloom}/scripts/update-mirrors.sh every 60 s; log ${log}."
