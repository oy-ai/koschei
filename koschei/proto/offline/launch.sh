#!/bin/zsh
# Launch the local-fork desktop app with no network except loopback (sandbox-exec), isolated state dirs.
export DSH_HOME=/private/tmp/claude-501/s/994649417558/scratchpad/dsh-offline/run4/home/.dsh
export KONYOK_DESKTOP_USER_DATA=/private/tmp/claude-501/s/994649417558/scratchpad/dsh-offline/run4/userdata
export KONYOK_BASE_URL=http://127.0.0.1:47913/v1
export KONYOK_API_KEY="$(cat /private/tmp/claude-501/s/994649417558/scratchpad/dsh-offline/bearer)"
export DSH_TELEMETRY_DISABLED=1
exec sandbox-exec -f /private/tmp/claude-501/s/994649417558/scratchpad/dsh-offline/offline.sb "/private/tmp/claude-501/s/994649417558/scratchpad/dsh-proto/apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" --remote-debugging-port=47920 "$@"
