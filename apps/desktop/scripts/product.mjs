/** Product identity of this fork for build scripts: the parsed src/product.json (the single branding file). */

import { readFileSync } from 'node:fs'

/** @type {{ version?: string, brand: { productName: string, appId: string, scheme: string, artifactName: string, homepage: string, engineHomepage: string, upstreamName: string, credit: string }, features: { autoUpdate: boolean, cloudAccount: boolean, internetTools: boolean } }} */
export const PRODUCT = JSON.parse(readFileSync(new URL('../src/product.json', import.meta.url), 'utf8'))
