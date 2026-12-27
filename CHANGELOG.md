# Koschei changelog

## 0.1.2

- Qwen4 35B-A3B is the default model. The download question shows the size and memory of every model and recommends one that fits the Mac.
- The konyok 0.1.0 engine.
- The chat says when the model is still being prepared.
- Koschei now needs macOS 15 or later.
- Electron 44.13.3 and updated npm packages with security fixes.
- Plugins with native code and Python packages with compiled parts still load, now in separate programs without microphone access. The main macOS app no longer switches off library validation.
- Before you install a plugin, Koschei now says that its native code runs too.
- The download has the same file name in every version: `Koschei-macos-arm64.dmg`.

Known limits: models were tested on the GPU only with macOS 27.2 on an M5 Ultra. The very first answer from a model took 30 to 40 seconds on that Mac. After that, loading a model took 5 to 20 seconds. A plugin that cannot load shows no reason.

## 0.1.0

First version of Koschei, a desktop application for running a local AI assistant, built on DeepSeek Harness and bundling the konyok inference engine.

- macOS (Apple Silicon) installer, signed with Developer ID and notarized and stapled by Apple.
- The konyok inference engine ships inside the application bundle.
- An offline-egress gate verifies the packaged app runs without unexpected network egress.

See NOTICE-koschei.md for licensing and third-party notices.
