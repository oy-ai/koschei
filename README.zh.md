# Koschei

[English](README.md) | 中文

Koschei 是在你自己的 Mac 上运行的桌面 AI 助手。它可以聊天、处理你的文件并运行命令，模型也在你的电脑上运行。

它基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 构建，并内置 [konyok](https://github.com/oy-ai/konyok) 推理引擎。Koschei 是独立项目，与 DeepSeek 没有关联，也未获其认可。

**为什么叫 Koschei？**
不死的科谢伊把自己的死亡藏了起来：针在蛋里，蛋在鸭子里，鸭子在兔子里，兔子在箱子里。
我们的应用也是这样。应用是箱子，里面是智能体，智能体里是 **konyok** 引擎，引擎里是计算核，核里是那根针：各项优化。它们既是速度的来源，也是弱点，所以每一项都会与精确模式对照检查。
而这个箱子从不离开你的电脑。

<details>
<summary>Русский</summary>

**Почему Кощей?**
Кощей прятал свою смерть: игла в яйце, яйцо в утке, утка в зайце, заяц в сундуке.
Наш устроен так же. Приложение — сундук. В нём агент, в агенте движок **Конёк**, в движке ядра, а в ядрах игла: оптимизации. В них и скорость, и уязвимость, поэтому каждая сверяется с точным режимом.
А сундук никогда не покидает твой компьютер.

</details>

## 系统要求

- 搭载 Apple 芯片的 Mac。目前没有适用于 Intel Mac、Windows 或 Linux 的版本。
- 一个模型。首次启动时，应用会提示从 huggingface.co 下载：

| 模型 | 下载大小 | Mac 内存 |
| --- | --- | --- |
| Qwen4 35B-A3B （默认） | 36.2 GB | 64 GB |
| Qwen3.6 35B-A3B | 22 GB | 36 GB |
| Qwen3.5 9B | 5.7 GB | 16 GB |
| Qwen3.5 4B | 2.7 GB | 8 GB |
| Qwen3.5 2B | 1.3 GB | 8 GB |

<a id="run"></a>

## 安装

从 [Releases](https://github.com/oy-ai/koschei/releases) 下载 `.dmg`，打开后将 Koschei 拖到“应用程序”。

## 隐私

聊天和文件都留在你的电脑上。应用没有账号、遥测和自动更新。它只在下载你选择的模型时使用网络；只有在 Models 菜单中打开“Allow internet tools”后，才会访问网页和安装插件。

## 安全

Koschei 是实验性软件，可以运行命令并修改文件。请先阅读[安全说明](SAFETY.zh.md)。

<a id="run-from-source"></a>

## 从源码构建

需要 Xcode 命令行工具、Node.js、pnpm（通过 `corepack`）和 Rust。

构建并打包引擎：

```sh
git clone https://github.com/oy-ai/konyok
cd konyok
cargo build --release -p konyok --features metal,metal-native
mkdir -p dist/konyok-local
cp target/release/konyok LICENSE NOTICE THIRD_PARTY_NOTICES dist/konyok-local/
tar -czf ../konyok-local.tar.gz -C dist konyok-local
cd ..
```

构建应用：

```sh
git clone https://github.com/oy-ai/koschei
cd koschei
corepack pnpm install
corepack pnpm run build
node apps/desktop/scripts/prepare-konyok.mjs ../konyok-local.tar.gz --no-verify
corepack pnpm run package:desktop:mac:arm64:unsigned --dir
```

应用位于 `apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/`。它没有经过 Apple 签名，仅供在你自己的电脑上使用。

## 开发

请从[开发指南](docs/development.zh.md)和[架构文档](docs/architecture.zh.md)开始。两者都来自 DeepSeek Harness，因此使用它的名称和包名。`docs/BRANDING.md` 列出了 Koschei 的改动。

报告问题和提交改动请参阅 [CONTRIBUTING.zh.md](CONTRIBUTING.zh.md)。

## 许可证

[MIT](LICENSE)。DeepSeek Harness：Copyright (c) 2026 DeepSeek；Koschei 的改动：Copyright (c) 2026 Andrei Iashchak。参见 [NOTICE-koschei.md](NOTICE-koschei.md) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。内置的 konyok 引擎采用自己的许可证 Apache-2.0。
