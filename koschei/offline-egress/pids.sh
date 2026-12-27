#!/bin/zsh
# Record the pids of the app (main, helpers, Host) and its konyok child every second until killed.
app=$1; userdata=$2; out=$3
while true; do
  { pgrep -f "$app/Contents" ; pgrep -f "$userdata/konyok/serve.toml" ; } 2>/dev/null >> "$out"
  sleep 1
done
