/** Product identity of this fork for build scripts. */
export declare const PRODUCT: {
  /** Koschei's own release version (Info.plist, artifact names, About); the bundled runtime keeps upstream's. */
  version?: string
  brand: { productName: string; appId: string; scheme: string; artifactName: string; homepage: string; engineHomepage: string; upstreamName: string; credit: string }
  features: { autoUpdate: boolean; cloudAccount: boolean; internetTools: boolean }
}
