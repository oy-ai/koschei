import { expect, it } from 'vitest'
import { PRODUCT, brandText } from '../src/product.ts'

it('rewrites the upstream product name in shell copy', () => {
  expect(brandText('Welcome to DeepSeek Harness')).toBe('Welcome to Koschei')
  expect(brandText('DeepSeek Harness ships DeepSeek Harness copy')).toBe('Koschei ships Koschei copy')
  expect(brandText('Unrelated copy')).toBe('Unrelated copy')
})

it('ships the Koschei brand identity', () => {
  expect(PRODUCT.brand.productName).toBe('Koschei')
  expect(PRODUCT.brand.appId).toBe('ai.oy-ai.koschei')
  expect(PRODUCT.brand.scheme).toBe('koschei')
  expect(PRODUCT.brand.artifactName).toBe('Koschei-${version}-${arch}')
  expect(PRODUCT.brand.homepage).toBe('https://github.com/oy-ai/koschei')
  expect(PRODUCT.brand.engineHomepage).toBe('https://github.com/oy-ai/konyok')
  expect(PRODUCT.brand.upstreamName).toBe('DeepSeek Harness')
  expect(PRODUCT.brand.credit).toContain('DeepSeek Harness')
  expect(PRODUCT.brand.credit).toContain('konyok')
})

it('keeps every update, cloud and internet feature switched off', () => {
  expect(PRODUCT.features).toEqual({ autoUpdate: false, cloudAccount: false, internetTools: false })
})

it('declares the konyok models behind the default model', () => {
  expect(PRODUCT.version).toMatch(/^\d+\.\d+\.\d+$/)
  expect(PRODUCT.konyok.contextWindow).toBeGreaterThan(0)
  expect(PRODUCT.konyok.models.length).toBeGreaterThan(0)
  for (const model of PRODUCT.konyok.models) {
    expect(model.ref).toMatch(/^hf:[^:/]+\/[^:]+:.+/)
    expect(model.name.length).toBeGreaterThan(0)
    expect(model.toolCalls.length).toBeGreaterThan(0)
  }
  expect(PRODUCT.konyok.models.map(model => model.ref)).toContain(PRODUCT.konyok.defaultModel)
})
