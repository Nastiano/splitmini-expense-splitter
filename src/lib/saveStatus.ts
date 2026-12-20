import { useSyncExternalStore } from 'react'

/** Whether the last attempt to save to the browser's storage failed. A tiny store so effects need no setState. */
let failed = false
const listeners = new Set<() => void>()

export function reportSave(ok: boolean): void {
  if (failed === !ok) return
  failed = !ok
  listeners.forEach((l) => l())
}

export const useSaveFailed = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => failed,
    () => false,
  )
