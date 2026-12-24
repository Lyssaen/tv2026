import type { ReactElement, ReactNode } from 'react'
import {
  IconAudioTrack,
  IconBroadcast,
  IconFullscreen,
  IconNext,
  IconPrevious,
  IconRefresh,
  IconSubtitles
} from '@renderer/components/ui/icons'
import { remoteActions, sendPlayer, useDrivenScreen, type RemoteAction } from '../lib/remote'
import { phoneStore, usePhone } from '../lib/store'
import { activeScreens, screenLabel } from '../lib/target'
import { Sheet, SheetRow } from '../ui/Sheet'
import { Empty } from '../ui/States'

/** Les commandes dont on se sert peu. La feuille reste ouverte pour les répéter. */
export function MoreSheet(): ReactElement {
  const screen = useDrivenScreen()
  const playing = usePhone((s) =>
    activeScreens(s).includes(screen) ? (screen === 'samsung' ? s.tv!.player : s.player!) : null
  )
  const actions = remoteActions(screen, playing)

  const row = (
    action: RemoteAction,
    command: string,
    title: string,
    icon: ReactNode,
    { detail, done }: { detail?: string | null; done?: string } = {}
  ): ReactElement | null =>
    actions.includes(action) ? (
      <SheetRow
        key={command}
        icon={icon}
        title={title}
        detail={detail ?? undefined}
        onSelect={() => {
          void sendPlayer(screen, command).then((sent) => {
            if (sent && done) phoneStore.set({ toast: done })
          })
        }}
      />
    ) : null

  return (
    <Sheet name="more" title={`Plus, ${screenLabel(screen)}`}>
      {playing ? (
        <>
          {row('audio', 'cycleAudio', 'Piste audio suivante', <IconAudioTrack size={22} />, {
            detail: playing.audioTrack,
            done: 'Changement de piste audio demandé'
          })}
          {row('subtitle', 'cycleSubtitle', 'Sous-titres suivants', <IconSubtitles size={22} />, {
            detail: 'subtitleTrack' in playing ? (playing.subtitleTrack ?? 'Aucun') : null,
            done: 'Changement de sous-titres demandé'
          })}
          {row('resync', 'resync', 'Sync son', <IconRefresh size={22} />, {
            detail: 'Si le son est en retard ou en avance',
            done: 'Resynchronisation demandée'
          })}
          {row('liveSync', 'toggleLiveSync', 'Anti-décalage', <IconBroadcast size={22} />, {
            detail: 'Pour un direct qui se décale',
            done: 'Anti-décalage : bascule demandée'
          })}
          {row('episode', 'previous', 'Précédent', <IconPrevious size={22} />)}
          {row('episode', 'next', 'Suivant', <IconNext size={22} />)}
          {row('fullscreen', 'fullscreen', 'Plein écran', <IconFullscreen size={22} />, {
            detail: 'fullscreen' in playing && playing.fullscreen ? 'Activé' : 'Désactivé'
          })}
        </>
      ) : (
        <Empty>Rien ne joue sur cet écran.</Empty>
      )}
    </Sheet>
  )
}
