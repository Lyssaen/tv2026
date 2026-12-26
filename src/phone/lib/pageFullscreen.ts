/**
 * La page en plein écran, sur Android : servie en HTTP, elle garde la barre
 * d'adresse de Chrome même ouverte depuis l'écran d'accueil. Un iPhone n'en a pas
 * besoin là, et ne sait le faire que pour une vidéo.
 */
import { useSyncExternalStore } from 'react'
import { phoneStore } from './store'
import { currentDevice, isStandalone } from './vlc'

export const canFillScreen = (): boolean =>
  currentDevice() === 'android' && !isStandalone() && document.fullscreenEnabled === true

export async function toggleFullScreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    phoneStore.set({ toast: 'Le plein écran n’est pas possible pour l’instant.' })
  }
}

const subscribe = (listener: () => void): (() => void) => {
  document.addEventListener('fullscreenchange', listener)
  return () => document.removeEventListener('fullscreenchange', listener)
}
/** On en sort aussi par le geste Retour : l'état vient du navigateur. */
export const useFullScreen = (): boolean =>
  useSyncExternalStore(subscribe, () => document.fullscreenElement !== null)
