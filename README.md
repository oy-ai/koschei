# Koschei

English | [中文](README.zh.md)

Koschei is a desktop AI assistant that runs on your own Mac. It chats, works with your files and runs commands, and the model runs on your computer.

It is built on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) and bundles the [konyok](https://github.com/oy-ai/konyok) inference engine. Koschei is an independent project; it is not affiliated with or endorsed by DeepSeek.

**Why Koschei?**
Koschei the Deathless hid his death: a needle in an egg, in a duck, in a hare, in a chest.
Ours is built the same way. The app is the chest. Inside is the agent, inside the agent the **konyok** engine, inside the engine the kernels, and in the kernels the needle: the optimizations. They are both its speed and its weak spot, so each one is checked against exact mode.
And the chest never leaves your machine.

<details>
<summary>Русский</summary>

**Почему Кощей?**
Кощей прятал свою смерть: игла в яйце, яйцо в утке, утка в зайце, заяц в сундуке.
Наш устроен так же. Приложение — сундук. В нём агент, в агенте движок **Конёк**, в движке ядра, а в ядрах игла: оптимизации. В них и скорость, и уязвимость, поэтому каждая сверяется с точным режимом.
А сундук никогда не покидает твой компьютер.

</details>

## Requirements

- A Mac with Apple Silicon and macOS 15 or later. There is no build for Intel Macs, Windows or Linux yet.
- A model, which the app offers to download from huggingface.co on first start:

| Model | Download | Mac memory |
| --- | --- | --- |
| Qwen4 35B-A3B (default) | 36.2 GB | 64 GB |
| Qwen3.6 35B-A3B | 22 GB | 36 GB |
| Qwen3.5 9B | 5.7 GB | 16 GB |
| Qwen3.5 4B | 2.7 GB | 8 GB |
| Qwen3.5 2B | 1.3 GB | 8 GB |

## Known limits

- Models were tested on the GPU only with macOS 27.2 on an M5 Ultra.
- The very first answer from a model took 30 to 40 seconds on that Mac, because the engine tests what runs fastest on your Mac and keeps the result. After that, loading a model took 5 seconds (Qwen3.5 4B) to 20 seconds (Qwen4). Once it is loaded, answers start at once.
- If a plugin cannot load, the app only shows "Not running", without the reason. A plugin you added by hand to `cordis.patch.yml` shows nothing.

<a id="run"></a>

## Install

Download [Koschei-macos-arm64.dmg](https://github.com/oy-ai/koschei/releases/latest/download/Koschei-macos-arm64.dmg), open it and drag Koschei to Applications.

## Privacy

Chats and files stay on your computer. The app has no account, no telemetry and no automatic updates. It uses the internet to download a model you chose, and for web pages and plugins only after you turn on "Allow internet tools" in the Models menu.

## Safety

Koschei is experimental. It can run commands and change files. Read the [safety notice](SAFETY.md) first.

<a id="run-from-source"></a>

## Build from source

You need Xcode command line tools, Node.js, pnpm (through `corepack`) and Rust.

Build the engine and pack it:

```sh
git clone https://github.com/oy-ai/konyok
cd konyok
cargo build --release -p konyok --features metal,metal-native
mkdir -p dist/konyok-local
cp target/release/konyok LICENSE NOTICE THIRD_PARTY_NOTICES dist/konyok-local/
tar -czf ../konyok-local.tar.gz -C dist konyok-local
cd ..
```

Build the app:

```sh
git clone https://github.com/oy-ai/koschei
cd koschei
corepack pnpm install
corepack pnpm run build
node apps/desktop/scripts/prepare-konyok.mjs ../konyok-local.tar.gz --no-verify
corepack pnpm run package:desktop:mac:arm64:unsigned --dir
```

The app is in `apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/`. It is not signed by Apple, so it is for your own computer only.

## Development

Start with the [development guide](docs/development.md) and the [architecture documentation](docs/architecture.md). Both come from DeepSeek Harness, so they use its name and package names. `docs/BRANDING.md` lists what Koschei changes.

See [CONTRIBUTING.md](CONTRIBUTING.md) for bug reports and changes.

## License

[MIT](LICENSE). DeepSeek Harness is Copyright (c) 2026 DeepSeek; the Koschei changes are Copyright (c) 2026 Andrei Iashchak. See [NOTICE-koschei.md](NOTICE-koschei.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The bundled konyok engine has its own license, Apache-2.0.
