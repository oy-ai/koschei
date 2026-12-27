#!/bin/zsh
# offline-egress gate (macOS): run the packaged app and its konyok child under a sandbox that denies every
# non-loopback outbound connection, drive startup / a chat turn with tool use / a model switch / Settings and
# Plugins, and fail on any network denial, any non-loopback socket, or a missing answer.
#
# Usage: gate.sh <Koschei.app> <models-dir> <model-a> <model-b> [out-dir]
#   models-dir  konyok cache that already holds model-a and model-b (the gate never downloads)
#   model-a/b   konyok refs with a tool-call-capable template (e.g. hf:unsloth/Qwen3.5-2B-GGUF:Q4_K_M)
# Pass criteria (plans/konyok-dsh-bundle.md "Offline test as a CI gate"):
#   1. no sandbox network-outbound denial for app or konyok processes (the Chromium IPv6 reachability probe is
#      allowlisted: one redacted "remote:*:443" denial per netlog UDP_CONNECT to [2001:4860:4860::8888]:443),
#   2. no non-loopback peer in lsof for those processes,
#   3. the chat turns return the expected answers, and quitting leaves no konyok process behind.
# Test-only flags: --no-sandbox (Chromium's sandbox cannot nest inside sandbox-exec), loopback CDP and inspector.
set -u
here=${0:A:h}
app=${1:?Koschei.app}; models=${2:?models dir}; model_a=${3:?model a}; model_b=${4:?model b}
out=${5:-$(mktemp -d /tmp/offline-egress.XXXXXX)}
mkdir -p "$out"; out=${out:A}; app=${app:A}
exe="$app/Contents/MacOS/$(defaults read "$app/Contents/Info.plist" CFBundleExecutable)"
run="$out/run"; rm -rf "$run"; mkdir -p "$run/userdata"
free_port() { python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()'; }
cdp=$(free_port); inspect=$(free_port)
started=$(date '+%Y-%m-%d %H:%M:%S')

"$here/monitor.sh" "$out/lsof.log" & monitor=$!
"$here/pids.sh" "$app" "$run/userdata" "$out/pids.log" & pidwatch=$!
cleanup() { kill $monitor $pidwatch 2>/dev/null; [[ -n ${apppid:-} ]] && kill -TERM $apppid 2>/dev/null; true; }
trap cleanup EXIT

launched_ms=$(python3 -c 'import time;print(int(time.time()*1000))')
KOSCHEI_USER_DATA="$run/userdata" KOSCHEI_KONYOK_MODELS_DIR="$models" KOSCHEI_KONYOK_MODEL="$model_a" \
KOSCHEI_NO_FIRST_MODEL_PROMPT=1 KOSCHEI_TEST_HOOKS=1 \
  sandbox-exec -f "$here/offline.sb" "$exe" --no-sandbox --remote-debugging-port=$cdp --inspect=127.0.0.1:$inspect \
  --log-net-log="$out/netlog.json" > "$out/app.log" 2>&1 &
apppid=$!

GATE_LAUNCHED_MS=$launched_ms node "$here/drive.mjs" $cdp $inspect "$model_b" "$out"; drive=$?

# Quit like a person would (SIGTERM -> app.quit), then make sure nothing is left running.
quit_at=$(date +%s)
kill -TERM $apppid 2>/dev/null
konyok_gone=; app_gone=
for i in {1..80}; do
  [[ -z $konyok_gone ]] && ! pgrep -f "$run/userdata/konyok" >/dev/null && konyok_gone=$(( $(date +%s) - quit_at ))
  [[ -z $app_gone ]] && ! pgrep -f "$app/Contents" >/dev/null && app_gone=$(( $(date +%s) - quit_at ))
  [[ -n $konyok_gone && -n $app_gone ]] && break
  sleep 0.5
done
echo "quit: konyok gone after ${konyok_gone:-never}s, app gone after ${app_gone:-never}s (limit 40 s)" | tee "$out/quit.txt"
leftover=$([[ -n $konyok_gone ]] && echo 0 || echo 1)
apppid=
pkill -KILL -f "$run/userdata" 2>/dev/null; pkill -KILL -f "$app/Contents" 2>/dev/null
sleep 2; kill $monitor $pidwatch 2>/dev/null

/usr/bin/log show --start "$started" --style compact --predicate 'eventMessage CONTAINS "network-outbound"' > "$out/sandbox-log.txt" 2>/dev/null
python3 -I "$here/check.py" "$out" "$drive" "$leftover"
