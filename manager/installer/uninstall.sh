#!/bin/sh
set -eu
case "$(uname)" in
 Darwin) APP="$HOME/Library/Application Support/CloudSkillsManager"; CONFIG="$HOME/Library/Application Support"; BROWSERS="Google/Chrome:Google/Chrome Beta:Google/Chrome Canary:Chromium:Microsoft Edge:BraveSoftware/Brave-Browser:Arc/User Data";;
 Linux) APP="${XDG_DATA_HOME:-$HOME/.local/share}/cloudskills"; CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}"; BROWSERS="google-chrome:google-chrome-beta:chromium:microsoft-edge:BraveSoftware/Brave-Browser:vivaldi";;
 *) exit 1;;
esac
OLDIFS="$IFS"; IFS=":"
for browser in $BROWSERS; do rm -f "$CONFIG/$browser/NativeMessagingHosts/com.cloudskills.host.json"; done
IFS="$OLDIFS"
rm -f "$APP/host.cjs" "$APP/targets.cjs" "$APP/run-host.sh"
rmdir "$APP" 2>/dev/null || true
echo "Cloud Skills Manager helper removed."
