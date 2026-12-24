import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startEvents } from './lib/events'
import { loadState, phoneStore } from './lib/store'
import './styles.css'

const events = startEvents({
  createSource: (url) => new EventSource(url),
  now: Date.now,
  onReconnect: () => void loadState(),
  isHidden: () => document.hidden
})
void loadState()

/** Au retour sur la page : le direct peut être mort, et l'état a pu changer. */
function onForeground(): void {
  if (document.hidden) return
  events.wake()
  void loadState()
}
document.addEventListener('visibilitychange', onForeground)
window.addEventListener('pageshow', onForeground)
window.addEventListener('online', onForeground)
window.addEventListener('offline', () => phoneStore.set({ connected: false }))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <h1 className="p-4 font-display text-2xl font-bold text-accent">Zapp</h1>
  </StrictMode>
)
