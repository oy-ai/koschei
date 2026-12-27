/**
 * Koschei brand occupants: the sidebar brand slots and the New Session hero mark. The Koschei preset disables
 * `ui-brand-official` (DeepSeek whale artwork) and inserts this row instead (apps/koschei-preset/cordis.patch.yml).
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { KoscheiMark, KoscheiName } from './KoscheiMark.tsx'

export { KoscheiMark, KoscheiName } from './KoscheiMark.tsx'

/** Required service: the UI slot registry. */
export const inject = ['slots']

/**
 * Fill the sidebar brand slots and the hero mark with the Koschei artwork.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('conversation.hero.brand.mark', () =>
    ctx.slots.register({ name: 'conversation.hero.brand.mark' }, KoscheiMark))
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, KoscheiMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name' }, KoscheiName)
    }))
}
