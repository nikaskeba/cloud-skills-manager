#!/bin/sh
set -eu
BASE_URL="${CLOUD_SKILLS_BASE_URL:-http://127.0.0.1:4173}"
NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || { echo 'Node.js 18+ is required.' >&2; exit 1; }
"$NODE_BIN" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)'
case "$(uname)" in
 Darwin) APP="$HOME/Library/Application Support/CloudSkillsManager"; CONFIG="$HOME/Library/Application Support"; BROWSERS="Google/Chrome:Google/Chrome Beta:Google/Chrome Canary:Chromium:Microsoft Edge:BraveSoftware/Brave-Browser:Arc/User Data";;
 Linux) APP="${XDG_DATA_HOME:-$HOME/.local/share}/cloudskills"; CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}"; BROWSERS="google-chrome:google-chrome-beta:chromium:microsoft-edge:BraveSoftware/Brave-Browser:vivaldi";;
 *) echo 'This installer supports macOS and Linux.' >&2; exit 1;;
esac
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
for file in host.cjs targets.cjs; do
 curl -fsSL "$BASE_URL/installer/$file" -o "$TMP/$file"
done
curl -fsSL "$BASE_URL/installer/checksums.txt" -o "$TMP/checksums.txt"
(cd "$TMP" && shasum -a 256 -c checksums.txt)
mkdir -p "$APP"
cp "$TMP/host.cjs" "$TMP/targets.cjs" "$APP/"
cat > "$APP/run-host.sh" <<WRAPPER
#!/bin/sh
exec "$NODE_BIN" "$APP/host.cjs"
WRAPPER
chmod 700 "$APP/run-host.sh"
OLDIFS="$IFS"; IFS=":"
for browser in $BROWSERS; do
 if [ -d "$CONFIG/$browser" ]; then
  dest="$CONFIG/$browser/NativeMessagingHosts"
  mkdir -p "$dest"
  "$NODE_BIN" -e 'const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify({name:"com.cloudskills.host",description:"Cloud Skills Manager",path:process.argv[2],type:"stdio",allowed_origins:["chrome-extension://angcjddffodmhcepedanobjocplpkadm/"]},null,2))' "$dest/com.cloudskills.host.json" "$APP/run-host.sh"
  echo "Registered $browser"
 fi
done
IFS="$OLDIFS"
"$NODE_BIN" -e 'const {spawnSync}=require("child_process");const b=Buffer.from(JSON.stringify({v:2,id:"selftest",action:"ping"}));const h=Buffer.alloc(4);h.writeUInt32LE(b.length);const p=spawnSync(process.argv[1],[],{input:Buffer.concat([h,b])});if(p.status!==0||p.stdout.length<4||!JSON.parse(p.stdout.subarray(4).toString()).ok)process.exit(1);console.log("Cloud Skills Manager helper connected.")' "$APP/run-host.sh"
