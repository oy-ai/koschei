import { useCallback, useSyncExternalStore } from 'react'
import type {
  ConversationLocationDataSource, ConversationLocationDataStore, ConversationTurnDataMap,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ChatNodeStore } from '../contract/snapshot.ts'

const EMPTY_SOURCE: ConversationLocationDataSource<undefined> = {
  getSnapshot: () => undefined,
  subscribe: () => () => {},
}

/**
 * Subscribe to one value from a Turn's keyed Location-data store.
 * @param data - current Turn data store, or absence for a Node outside a Turn.
 * @param key - declaration-merged business key.
 * @returns the current value for that key.
 */
export function useTurnDataValue<Key extends Extract<keyof ConversationTurnDataMap, string>>(
  data: ConversationLocationDataStore<ConversationTurnDataMap> | undefined,
  key: Key,
): Readonly<ConversationTurnDataMap[Key]> | undefined {
  const source = data?.source(key) ?? EMPTY_SOURCE
  return useSyncExternalStore(source.subscribe, source.getSnapshot)
}

/**
 * Watch whether the model has produced any output in one Turn.
 * @param nodes - current Chat node store.
 * @param turn - Turn to watch.
 * @returns true while no Assistant step of the Turn holds a block.
 */
export function useTurnUnanswered(nodes: ChatNodeStore, turn: number): boolean {
  const steps = nodes.turnDataSource(turn, 'assistant-step')
  return useSyncExternalStore(
    useCallback(listener => steps.subscribe(listener), [steps]),
    () => steps.getSnapshot().every(step => step.blocks.length === 0),
  )
}
