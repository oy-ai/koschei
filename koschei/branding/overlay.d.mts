/** Rewrite one text body with the global brand rules, keeping the allowlisted credit lines byte-identical. */
export declare function rebrandText(text: string): string
/** Apply the brand overlay to a build-output tree; `include` limits the global rules to these relative prefixes. */
export declare function applyBrandOverlay(root: string, options?: { include?: string[] }): { files: number, assets: number }
/** Gate over (relative path, contents) pairs: `path:line: text` for each remaining upstream brand string. */
export declare function findBrandLeaks(files: Iterable<[string, string]>): string[]
/** Gate over a packaged app's app.asar text files, terminal launcher and Info.plist. */
export declare function checkPackagedApp(resourcesDir: string, infoPlist: string | undefined): Promise<string[]>
