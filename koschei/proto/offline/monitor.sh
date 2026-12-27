#!/bin/zsh
# sample all inet sockets every 0.5 s; post-filter by pid later
out=$1
while true; do
  ts=$(date +%H:%M:%S.%N 2>/dev/null || date +%H:%M:%S)
  /usr/sbin/lsof -nP -i 2>/dev/null | awk -v ts="$(date +%T)" 'NR>1{print ts" "$0}' >> $out
  sleep 0.5
done
