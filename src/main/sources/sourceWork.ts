/**
 * Tracks provider work that writes into the active source database over a long
 * time (catalogue / series / live / guide refreshes). The active source cannot
 * be switched while one runs, so no import ever lands in the wrong database.
 */

let inFlight = 0

/** Run `fn` as source-bound work. */
export async function trackSourceWork<T>(fn: () => Promise<T>): Promise<T> {
  inFlight++
  try {
    return await fn()
  } finally {
    inFlight--
  }
}

/** Number of source-bound tasks currently running. */
export function sourceWorkInFlight(): number {
  return inFlight
}
