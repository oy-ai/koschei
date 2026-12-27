/**
 * Product identity and feature switches of this fork, read from `product.json` beside this file.
 * The name, application id, URL scheme, artifact name and links live only in `product.json`; the
 * electron-builder configuration reads the same file.
 */

import product from './product.json' with { type: 'json' }

/** Product branding: the only place the application name and links are written. */
export interface ProductBrand {
  readonly productName: string
  readonly appId: string
  /** URL scheme without `://`. */
  readonly scheme: string
  readonly artifactName: string
  readonly homepage: string
  readonly engineHomepage: string
  /** Upstream product name that shell copy is rewritten from. */
  readonly upstreamName: string
  readonly credit: string
}

/** One downloadable model the Models menu offers. */
export interface ProductModel {
  /** konyok pull reference, e.g. `hf:<org>/<repo>:<quant>`. */
  readonly ref: string
  readonly name: string
  /** Download size in GB. */
  readonly downloadGb: number
  /** Smallest amount of computer memory, in GB, that runs the model with everything loaded. */
  readonly memoryGb: number
  /** konyok tool-call parser id the model's chat template uses. */
  readonly toolCalls: string
}

/** Full product configuration. */
export interface Product {
  /** Koschei's own release version; electron-builder ships it as the app version. */
  readonly version?: string
  readonly brand: ProductBrand
  readonly features: { readonly autoUpdate: boolean; readonly cloudAccount: boolean; readonly internetTools: boolean }
  readonly konyok: { readonly defaultModel: string; readonly contextWindow: number; readonly models: readonly ProductModel[] }
}

/** The product configuration shipped with this build. */
export const PRODUCT: Product = product

/**
 * Replace the upstream product name in shell copy with this product's name.
 * @param text - Localized shell copy.
 * @returns The same copy naming this product.
 */
export function brandText(text: string): string {
  return text.replaceAll(PRODUCT.brand.upstreamName, PRODUCT.brand.productName)
}
