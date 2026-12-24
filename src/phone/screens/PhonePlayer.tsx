import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react'
import type { PhoneAudioTrack } from '@shared/types/phoneApi'
import { IconPause, IconPlay, IconX } from '@renderer/components/ui/icons'
import { Spinner } from '@renderer/components/ui/Spinner'
import { fmtTime } from '../lib/format'
import { continueOnTv, launch, openInVlc, phonePlayer, resumeOnOrigin } from '../lib/launch'
import { useNav } from '../lib/nav'
import type { PhonePlayback } from '../lib/phonePlayer'
import { payloadKey, phoneStore } from '../lib/store'
import { onScreen } from '../lib/target'
import { Button, IconButton } from '../ui/Button'
import { Frame } from '../ui/Frame'
import { ScreenIcon } from '../ui/ScreenIcon'
import { Empty } from '../ui/States'

/** La lecture dans la page. La quitter l'arrête, position enregistrée. */
export function PhonePlayer(): ReactElement {
  const { back } = useNav()
  const playback = useSyncExternalStore(phonePlayer.subscribe, phonePlayer.get)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => phonePlayer.attach(video.current!), [])

  return (
    <Frame
      top={
        <header className="flex min-h-14 items-center gap-2.5 pr-1.5 pl-4">
          <h1 className="line-clamp-2 min-w-0 flex-1 text-[19px] leading-tight font-extrabold wrap-anywhere">
            {playback?.title ?? 'Lecture'}
          </h1>
          <IconButton label="Fermer" onClick={back}>
            <IconX size={22} strokeWidth={2} />
          </IconButton>
        </header>
      }
    >
      <div className="mx-auto max-w-[860px] short:flex short:max-w-none short:items-start short:gap-2 short:pl-4">
        <div
          hidden={!playback}
          className="relative aspect-video overflow-hidden bg-black short:w-[56%] short:flex-none short:rounded-xl"
        >
          <video ref={video} playsInline preload="auto" className="size-full" />
          {playback && <Overlay playback={playback} />}
        </div>
        {playback ? (
          <div className="flex min-w-0 flex-1 flex-col gap-5 px-5 pt-4 short:gap-3 short:pt-0">
            <Controls playback={playback} onFullscreen={() => enterFullscreen(video.current!)} />
          </div>
        ) : (
          <Empty>Rien ne joue sur ce téléphone. Choisis un film, une série ou une chaîne.</Empty>
        )}
      </div>
    </Frame>
  )
}

/** Sur la vidéo : l'attente, ou le geste que réclame le navigateur. */
function Overlay({ playback: { phase } }: { playback: PhonePlayback }): ReactElement {
  return (
    <>
      <div role="status">
        {(phase === 'preparing' || phase === 'loading') && (
          <p className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 text-sm font-semibold">
            <Spinner size={28} />
            {phase === 'preparing' ? 'Préparation de la vidéo…' : 'Chargement…'}
          </p>
        )}
      </div>
      {phase === 'blocked' && (
        <div className="absolute inset-0 grid place-items-center bg-black/60">
          <Button onClick={phonePlayer.toggle}>
            <IconPlay size={18} />
            Lancer la lecture
          </Button>
        </div>
      )}
    </>
  )
}

function Controls({
  playback,
  onFullscreen
}: {
  playback: PhonePlayback
  onFullscreen: () => void
}): ReactElement {
  const { phase, message, live, local, origin, request, audioTracks } = playback
  const idle = phase === 'stopped' || phase === 'error'
  const { next } = request
  const nextFirst = phase === 'ended' && next !== undefined
  return (
    <>
      <div role="status" className="empty:hidden">
        {idle && <Notice>{message ?? 'La lecture est arrêtée sur ce téléphone.'}</Notice>}
        {phase === 'ended' && <Notice>{live ? 'Le direct s’est arrêté.' : 'C’est la fin.'}</Notice>}
      </div>
      {live ? (
        !idle && <p className="text-center text-sm font-bold text-red-400">En direct</p>
      ) : (
        <Progress key={payloadKey(request.payload)} playback={playback} />
      )}
      {idle ? (
        <Button tone="secondary" onClick={() => void phonePlayer.retry()}>
          {phase === 'error' ? 'Réessayer' : 'Reprendre ici'}
        </Button>
      ) : (
        <Transport playback={playback} />
      )}
      {audioTracks.length > 1 && !idle && <AudioTracks playback={playback} />}
      <div className="flex flex-col gap-2">
        {next && (
          <Button
            tone={nextFirst ? 'primary' : 'secondary'}
            onClick={() => void launch(next, 'phone')}
          >
            <span className="line-clamp-2 wrap-anywhere">Suivant : {next.title}</span>
          </Button>
        )}
        {origin && phase === 'error' ? (
          <Move
            screen={origin.screen}
            label={`Reprendre ${onScreen(origin.screen)}`}
            run={resumeOnOrigin}
          />
        ) : (
          <Move
            screen="samsung"
            label="Continuer sur la TV"
            run={continueOnTv}
            secondary={nextFirst}
          />
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button tone="secondary" className="px-2!" disabled={idle} onClick={onFullscreen}>
            Plein écran
          </Button>
          <Button
            tone="secondary"
            className="px-2!"
            onClick={() => void openInVlc({ ...request, title: playback.title })}
          >
            Ouvrir dans VLC
          </Button>
        </div>
      </div>
      {local && (
        <p className="text-center text-xs text-emerald-400">
          Fichier de ton PC : la TV peut lire autre chose en même temps.
        </p>
      )}
    </>
  )
}

function Notice({ children }: { children: string }): ReactElement {
  return <p className="text-center text-balance wrap-anywhere text-gray-300">{children}</p>
}

/** Passe la lecture à un autre écran. */
function Move({
  screen,
  label,
  run,
  secondary = false
}: {
  screen: 'samsung' | 'pc'
  label: string
  run: () => Promise<void>
  secondary?: boolean
}): ReactElement {
  const [busy, setBusy] = useState(false)
  return (
    <Button
      tone={secondary ? 'secondary' : 'primary'}
      className="min-h-[54px]!"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        void run().finally(() => setBusy(false))
      }}
    >
      {busy ? <Spinner size={18} /> : <ScreenIcon screen={screen} />}
      {label}
    </Button>
  )
}

function Progress({
  playback: { positionSecs, durationSecs }
}: {
  playback: PhonePlayback
}): ReactElement {
  /** Où le doigt tient le curseur, avant de le lâcher. */
  const [held, setHeld] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  // `onChange` de React suit chaque mouvement ; l'événement natif ne vient qu'une fois lâché.
  useEffect(() => {
    const el = input.current
    if (!el) return
    const commit = (): void => {
      setHeld(null)
      void phonePlayer.seek(Number(el.value))
    }
    el.addEventListener('change', commit)
    return () => el.removeEventListener('change', commit)
  }, [durationSecs])

  if (!durationSecs) {
    return <p className="text-center text-sm text-gray-400 tabular-nums">{fmtTime(positionSecs)}</p>
  }
  const at = Math.min(held ?? positionSecs, durationSecs)
  return (
    <div>
      <input
        ref={input}
        type="range"
        className="seek"
        min={0}
        max={Math.floor(durationSecs)}
        value={at}
        aria-label="Position dans la vidéo"
        aria-valuetext={`${fmtTime(at)} sur ${fmtTime(durationSecs)}`}
        style={{ '--at': `${(at / durationSecs) * 100}%` } as React.CSSProperties}
        onChange={(e) => setHeld(Number(e.target.value))}
      />
      <p className="-mt-2 flex justify-between text-xs text-gray-400 tabular-nums">
        <span>{fmtTime(at)}</span>
        <span>−{fmtTime(durationSecs - at)}</span>
      </p>
    </div>
  )
}

const ROUND = 'grid size-[60px] flex-none place-items-center rounded-full disabled:opacity-60'

function Transport({
  playback: { phase, live, durationSecs, positionSecs }
}: {
  playback: PhonePlayback
}): ReactElement {
  const playing = phase === 'playing' || phase === 'loading' || phase === 'preparing'
  const Icon = playing ? IconPause : IconPlay
  const skip = (label: string, by: number): ReactElement | null =>
    live || !durationSecs ? null : (
      <button
        type="button"
        onClick={() => void phonePlayer.seek(positionSecs + by)}
        className={`${ROUND} bg-surface-raised text-[13px] font-bold active:bg-surface-overlay`}
      >
        {label}
      </button>
    )
  return (
    <div className="flex items-center justify-center gap-[26px]">
      {skip('−15 s', -15)}
      <button
        type="button"
        aria-label={playing ? 'Pause' : phase === 'ended' ? 'Revoir depuis le début' : 'Lecture'}
        disabled={phase === 'preparing'}
        onClick={phonePlayer.toggle}
        className={`${ROUND} size-[68px]! bg-accent text-accent-fg active:bg-accent-hover`}
      >
        <Icon size={24} />
      </button>
      {skip('+30 s', 30)}
    </div>
  )
}

function trackLabel({ title, language, audioOrder }: PhoneAudioTrack): string {
  const code = language?.toUpperCase()
  if (title) return code ? `${title} (${code})` : title
  return code ?? `Piste ${audioOrder + 1}`
}

function AudioTracks({
  playback: { audioTracks, selectedAudio }
}: {
  playback: PhonePlayback
}): ReactElement {
  return (
    <label className="flex items-center gap-3 text-sm font-semibold">
      Piste audio
      {/* 16 px : en dessous, iOS zoome sur la page. */}
      <select
        value={selectedAudio ?? undefined}
        onChange={(e) => void phonePlayer.setAudio(Number(e.target.value))}
        className="h-12 min-w-0 flex-1 truncate rounded-xl bg-surface-overlay px-3 text-base font-normal"
      >
        {audioTracks.map((track) => (
          <option key={track.audioOrder} value={track.audioOrder}>
            {trackLabel(track)}
          </option>
        ))}
      </select>
    </label>
  )
}

/** L'iPhone ne met en plein écran que la vidéo, par sa propre méthode. */
function enterFullscreen(video: HTMLVideoElement): void {
  const ios = video as HTMLVideoElement & { webkitEnterFullscreen?: () => void }
  const refused = (): void =>
    phoneStore.set({ toast: 'Le plein écran n’est pas possible pour l’instant.' })
  try {
    if (ios.webkitEnterFullscreen) ios.webkitEnterFullscreen()
    else void video.requestFullscreen().catch(refused)
  } catch {
    refused()
  }
}
