/**
 * Wires the source manager to the singletons that use the provider connection
 * (player, recordings, phone remote streams, download queue) and to the
 * renderer events. Kept apart from sourceManager.ts so the switch logic stays
 * unit-testable without Electron services.
 */

import { EventChannels, type EventEmitterFn } from '@shared/index'
import { downloadManager } from '../downloads/DownloadManager'
import { connectionLock } from '../lock/ConnectionLock'
import { appLog } from '../log/logger'
import { clearAllCatalogCaches, invalidateM3uImportCache } from '../m3u/m3uService'
import { playerController } from '../player/PlayerController'
import { reminderScheduler } from '../reminders/ReminderScheduler'
import { remoteServer } from '../remoteServer/RemoteServer'
import { clearEpgMemoryCache } from '../xtream/liveService'
import { attachSourceHooks } from './sourceManager'

/** Wait until nobody holds the connection lock (bounded). */
async function waitForLockFree(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (connectionLock.isBusy() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50))
  }
  if (connectionLock.isBusy()) {
    appLog.warn('sources', 'Connexion toujours occupée après l’arrêt : changement de source forcé')
  }
}

export function wireSources(emit: EventEmitterFn): void {
  attachSourceHooks({
    busyHolder: () => {
      // A quality probe is brief: quiesce simply waits for it.
      const holder = connectionLock.current()
      return holder === 'download' || holder === 'playback' ? holder : null
    },
    quiesce: async () => {
      appLog.info('sources', 'Changement de source : arrêt des lectures et des téléchargements')
      // Scheduled recordings: the file written so far is kept in the Bibliothèque.
      reminderScheduler.stop()
      remoteServer.releaseProviderStreams()
      await playerController.stop()
      await downloadManager.suspend()
      await waitForLockFree(5_000)
    },
    resume: ({ catalogStale }) => {
      clearEpgMemoryCache()
      invalidateM3uImportCache()
      if (catalogStale) clearAllCatalogCaches()
      downloadManager.start()
      reminderScheduler.start()
      remoteServer.notifyPlayerChanged()
    },
    connectionChanged: () => {
      clearEpgMemoryCache()
      invalidateM3uImportCache()
    },
    emitChanged: (state) => emit(EventChannels.SOURCES_CHANGED, state)
  })
}
