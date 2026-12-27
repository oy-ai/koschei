# Koschei branding over upstream DeepSeek Harness

Koschei is a fork of DeepSeek Harness. Every user-visible "DeepSeek Harness" / "DSH" name and the DeepSeek whale
artwork are replaced, but the upstream sources stay as close to upstream as possible so upstream merges stay
conflict-free. Branding is applied in three layers, in this order of preference.

## 1. Upstream extension points

| What | Where |
| --- | --- |
| App name, bundle id, URL scheme, artifact names, About credit and links | `apps/desktop/src/product.json` (read by `electron-builder-config.mjs` and the shell) |
| App version shown to users (Info.plist, artifact names, About) | `product.json` `version`, shipped through electron-builder `extraMetadata.version`; the bundled runtime and all workspace `package.json` files keep the upstream version |
| macOS / Windows app icons | `apps/desktop/resources/icon-macos.png`, `icon-windows.png`, `icon.png` (from `koschei/tools/icon.py`) |
| Windows tray icon | `koschei/branding/assets/tray-windows.ico`, selected in `electron-builder-config.mjs` |
| Sidebar brand mark and name, New Session hero mark | plugin `packages/client/ui-brand-koschei` fills the upstream slots `sidebar.brand.mark`, `sidebar.brand.name`, `conversation.hero.brand.mark`; `apps/koschei-preset/cordis.patch.yml` disables `ui-brand-official` (whale artwork, home whale) and inserts it |
| Desktop shell copy (menus, tray, dialogs, welcome) | `brandText()` in `apps/desktop/src/product.ts` rewrites `upstreamName` to `productName` at runtime; the overlay below also rewrites the built `lib/` |

## 2. Build-time overlay

`koschei/branding/overlay.mjs` applies `koschei/branding/brand.json` to build output only; it is idempotent.

- `brand.json` `replace` / `regex`: string rules for every text file of the bundled runtime's own `@deepseek-ai/*`
  packages (web UI bundles, locale catalogs in all languages, plugin descriptions, system prompt, docs) and the shell
  `lib/`. `keep` lists the lines that must stay byte-identical (the "Built on DeepSeek Harness" credit).
- `scoped`: rules for one file each (default workspace folder `<Documents>/Koschei`, terminal launcher executable name).
- `assets`: binary/asset replacements in the web UI build (favicons, PWA icons), sources in `koschei/branding/assets/`
  (regenerate with `python3 koschei/branding/gen-icons.py`).

Hooks (the only upstream files that call it):

- `apps/desktop/scripts/prepare-dsh.ts`: step `koschei:brand-overlay` right after the runtime tree is materialized,
  before native signing and before the runtime integrity descriptor is written.
- `apps/desktop/scripts/electron-builder-config.mjs` `beforePack`: overlay on `apps/desktop/lib` and the terminal launcher.

## 3. Build gate

`electron-builder-config.mjs` `afterPack` runs `checkPackagedApp()`: it reads every text file the app loads from
`app.asar` (shell, runtime `@deepseek-ai/*` packages, web UI), the terminal launcher and `Info.plist`, and fails the
package when "DeepSeek Harness" or a standalone "DSH" remains. Allowed: the credit line (`brand.json` `keep`),
`LICENSE*` / `NOTICE*` / `THIRD_PARTY_NOTICES*` files, `notices/`, source maps and `.d.ts` type files.
Run it by hand on any build: `node koschei/branding/overlay.mjs check <path>/Koschei.app`.

Lower-case `dsh` stays: it is the terminal command name and the prefix of package names and environment variables.

## In-place edits of upstream files

Kept to wiring only:

| File | Change |
| --- | --- |
| `apps/desktop/scripts/prepare-dsh.ts` | import + one `packagingStep` calling the overlay |
| `apps/desktop/scripts/electron-builder-config.mjs` | overlay in `beforePack`, gate in `afterPack`, shipped version, tray icon path (file already carries the fork's product wiring) |
| `tsconfig.base.json`, `tsconfig.client.json` | one path alias / one project reference for `ui-brand-koschei` |
| `pnpm-lock.yaml` | the new workspace package |

## Not covered (not user-visible)

Package names (`@deepseek-ai/dsh-*`), repository URLs in `package.json`, HTTP `User-Agent` / attribution headers
(`deepseek-harness/…`), internal ids and URNs, upstream developer docs and READMEs in the source tree, and the
upstream release pipeline file names (`deepseek-harness-<version>-…` in the signed upload scripts).

## Logo candidates

Three hand-drawn mark concepts live in `koschei/branding/logo-candidates/` (`a.svg`, `b.svg`, `c.svg`). Shipped
assets stay unchanged until one concept is picked; rendered previews (app icon, tray template, 16 px favicon) ship
with the preview work. Each candidate is a 64-unit SVG built from the brand palette — `#182634` navy squircle,
`#EEE8DA` cream linework, `#D6AA48` gold needle — and draws from the fairy tale's nested hiding places (chest,
hare, duck, egg, needle) with no skull and no robot. The flat geometry and the two-accent palette keep the set at
home next to konyok and the bayun landing.

- `a.svg` — the hare: two long ears rise behind a standing egg pierced by the gold needle. At 16 px it reads as
  ears plus egg; the needle crosses the shell outline, so the linework survives a one-color tray template once the
  squircle background is dropped.
- `b.svg` — the duck: a duck leans over the egg, bill at the shell, needle through the middle. The solid duck
  silhouette and the outlined egg keep the two figures apart at small sizes.
- `c.svg` — the chain chest: a lidded chest bound by two gold straps, an egg lock straddling the lid line and the
  needle through it. The chest is the outermost hiding place, so it anchors the set.

All three are outline-first: the squircle is background only, the motifs are linework that reads in one color, and
the corner radius matches macOS app-icon curvature closely enough for candidate review.
