#!/bin/zsh
# Sample every inet socket on the machine twice a second until killed; check.py keeps only the app's processes.
out=$1
while true; do
  /usr/sbin/lsof -nP -i 2>/dev/null | awk -v ts="$(date +%s)" 'NR>1{print ts" "$0}' >> "$out"
  sleep 0.5
done
