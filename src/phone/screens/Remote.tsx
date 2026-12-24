import {
  useEffect,
  useState,
  type Dispatch,
  type FormEvent,
  type ReactElement,
  type ReactNode,
  type SetStateAction,
  type SVGProps
} from 'react'
import {
  IconBroadcast,
  IconFilm,
  IconHome,
  IconPause,
  IconPlay,
  IconStop,
  IconVolume,
  IconVolumeMute,
  IconX
} from '@renderer/components/ui/icons'
import { cn } from '@renderer/components/ui/cn'
import { Spinner } from '@renderer/components/ui/Spinner'
import { api } from '../lib/api'
import { fmtTime } from '../lib/format'
import { canPlayHere, continuePayload, continueOnPhone } from '../lib/launch'
import { useNav } from '../lib/nav'
import {
  choosePilot,
  createLatest,
  reachable,
  remoteActions,
  sendPlayer,
  skipSteps,
  stillHeld,
  useDrivenScreen,
  type RemoteAction,
  type RemoteScreen
} from '../lib/remote'
import { playingOn } from '../lib/screens'
import { applyPlayer, phoneStore, usePhone } from '../lib/store'
import { activeScreens, onScreen, screenLabel } from '../lib/target'
import { IconButton } from '../ui/Button'
import { Frame } from '../ui/Frame'
import { IconBack, IconKeyboard, IconMore, IconPhone } from '../ui/icons'
import { Pad } from '../ui/Pad'
import { ScreenIcon } from '../ui/ScreenIcon'
import { Slider } from '../ui/Slider'
import { useNavKeys } from '../ui/useNavKeys'
import type { PlayerStatus } from '@shared/types/player'
import type { TvPlayerState } from '@shared/types/phoneApi'

const STOP_ARMED_MS = 3000
const VOLUME_HELD_MS = 1500

type Playing = TvPlayerState | PlayerStatus

/** La télécommande de la TV ou du PC, à une main et sans regarder. */
export function Remote(): ReactElement {
  const screen = useDrivenScreen()
  const enabled = usePhone((s) => reachable(s, screen))
  const playing = usePhone((s): Playing | null =>
    activeScreens(s).includes(screen)
      ? ((screen === 'samsung' ? s.tv!.player : s.player) as Playing)
      : null
  )
  const actions = remoteActions(screen, playing)
  const has = (action: (typeof actions)[number]): boolean => actions.includes(action)
  const { openSheet } = useNav()
  const keys = useNavKeys(screen, enabled)
  const [typing, setTyping] = useState(false)
  /** Ce qui est en cours : un autre titre ou un autre écran repart de zéro. */
  const id = playing && 'payload' in playing ? playing.payload?.id : undefined
  const subject = `${screen}:${id ?? ''}:${playing?.title ?? ''}`

  return (
    <Frame top={<RemoteHeader screen={screen} />} fill>
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-evenly gap-2.5 px-5 short:grid short:max-w-[860px] short:grid-cols-2 short:content-start short:gap-x-5">
        <div className="flex flex-col gap-2.5 short:col-start-1">
          {typing ? (
            <Keyboard screen={screen} disabled={!enabled} onDone={() => setTyping(false)} />
          ) : (
            <NowPlaying screen={screen} playing={playing} />
          )}
          {playing && (
            <Controls
              key={subject}
              screen={screen}
              playing={playing}
              actions={actions}
              disabled={!enabled}
              seekable={!typing && has('seekBar')}
            />
          )}
        </div>
        <div className="flex flex-col gap-2.5 short:col-start-2 short:row-span-2 short:row-start-1">
          <Pad keys={keys} disabled={!enabled} />
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            <Key
              icon={<IconBack size={20} />}
              disabled={!enabled}
              onClick={() => keys.press('back')}
            >
              Retour
            </Key>
            <Key
              icon={<IconHome size={20} />}
              disabled={!enabled}
              onClick={() => keys.press('home')}
            >
              Accueil
            </Key>
            <Key
              icon={<IconKeyboard size={20} />}
              disabled={!enabled}
              expanded={typing}
              onClick={() => setTyping(!typing)}
            >
              Clavier
            </Key>
            {playing && (
              <Key
                icon={<IconMore size={20} />}
                disabled={!enabled}
                onClick={() => openSheet('more')}
              >
                Plus
              </Key>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2 short:col-start-1">
          {has('volume') && <Volume disabled={!enabled} />}
          {playing && (
            <div className="flex gap-2">
              <ContinueHere screen={screen} disabled={!enabled} />
              <Stop key={subject} screen={screen} disabled={!enabled} />
            </div>
          )}
        </div>
      </div>
    </Frame>
  )
}

/** Le bouton de l'écran passe de l'un à l'autre quand les deux lisent. */
function RemoteHeader({ screen }: { screen: RemoteScreen }): ReactElement {
  const { back, openSheet } = useNav()
  const both = usePhone((s) => activeScreens(s).length === 2)
  const enabled = usePhone((s) => reachable(s, screen))
  const other = screen === 'samsung' ? 'pc' : 'samsung'
  return (
    <header className="flex h-14 items-center gap-2.5 pr-1.5 pl-4">
      <h1 className="min-w-0 flex-1 truncate text-[21px] font-extrabold">Télécommande</h1>
      <button
        type="button"
        aria-label={`Pilotage : ${screenLabel(screen)}. ${both ? `Passer ${other === 'pc' ? 'au PC' : 'à la TV'}` : 'Choisir l’écran'}`}
        onClick={() => (both ? choosePilot(other) : openSheet('target'))}
        className="flex h-11 flex-none items-center gap-2 rounded-full bg-surface-overlay px-3.5 text-sm font-semibold active:bg-gray-700"
      >
        <ScreenIcon
          screen={screen}
          size={19}
          className={enabled ? 'text-emerald-400' : 'text-gray-400'}
        />
        {screenLabel(screen)}
      </button>
      <IconButton label="Fermer" onClick={back}>
        <IconX size={22} strokeWidth={2} />
      </IconButton>
    </header>
  )
}

/** Le titre et son état ; sans lecture, pourquoi il n'y a rien. */
function NowPlaying({
  screen,
  playing
}: {
  screen: RemoteScreen
  playing: Playing | null
}): ReactElement {
  const pending = usePhone((s) => (s.pending?.screen === screen ? s.pending.title : null))
  const label = usePhone((s) =>
    activeScreens(s).includes(screen) ? playingOn(screen, s).label : null
  )
  const tv = usePhone((s) => (screen === 'samsung' ? (s.tv ? s.tv.online : null) : true))

  let title = playing?.title || (playing ? 'Lecture en cours' : null)
  let detail = label
  let details: string | null = null
  if (pending) {
    title = pending
    detail = `Lancement ${onScreen(screen)}…`
  } else if (playing) {
    const tracks = [
      'subtitleTrack' in playing
        ? playing.local && 'Fichier du PC'
        : playing.source === 'local' && 'Fichier du PC',
      playing.audioTrack,
      'subtitleTrack' in playing && playing.subtitleTrack && `ST : ${playing.subtitleTrack}`
    ]
    details = tracks.filter(Boolean).join(' · ')
  } else if (tv === false) {
    title = 'La TV est hors ligne. Ouvre Zapp sur la TV.'
  } else if (tv === null) {
    title = 'Vérification de la TV…'
  } else {
    title = `Rien ne joue ${onScreen(screen)}`
  }
  const Icon = playing && 'live' in playing && playing.live ? IconBroadcast : IconFilm
  return (
    <div role="status" className="flex min-h-[66px] items-center gap-3.5">
      <span className="grid h-[66px] w-11 flex-none place-items-center rounded-lg bg-surface-raised text-gray-400">
        {pending ? <Spinner size={20} /> : <Icon size={20} />}
      </span>
      <div className="min-w-0 flex-1">
        <h2
          className={cn(
            'line-clamp-2 leading-tight font-bold wrap-anywhere',
            playing || pending ? 'text-xl' : 'text-base'
          )}
        >
          {title}
        </h2>
        {detail && <p className="truncate text-[13px] text-emerald-400">{detail}</p>}
        {details && <p className="truncate text-xs text-gray-400">{details}</p>}
      </div>
    </div>
  )
}

interface Asked {
  to: number
  at: number
}

/**
 * Une valeur demandée, montrée à la place de celle annoncée tant que `keep` le
 * dit, et `ms` au plus.
 */
function useAsked(
  announced: number,
  keep: (asked: Asked, announced: number, now: number) => boolean,
  ms: number
): [number, Dispatch<SetStateAction<Asked | null>>] {
  const [asked, setAsked] = useState<Asked | null>(null)
  useEffect(() => {
    if (asked && !keep(asked, announced, Date.now())) setAsked(null)
  }, [asked, announced, keep])
  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(() => setAsked(null), ms)
    return () => clearTimeout(timer)
  }, [asked, ms])
  return [asked ? asked.to : announced, setAsked]
}

const ROUND =
  'grid size-[60px] flex-none place-items-center rounded-full bg-surface-raised text-[13px] font-bold active:bg-surface-overlay disabled:opacity-50'

/** La barre et les boutons de la lecture, qui partagent la position demandée. */
function Controls({
  screen,
  playing,
  actions,
  disabled,
  seekable
}: {
  screen: RemoteScreen
  playing: Playing
  actions: RemoteAction[]
  disabled: boolean
  seekable: boolean
}): ReactElement {
  const [position, ask] = useAsked(Math.floor(playing.positionSecs), stillHeld, 8000)
  const duration = Math.floor(playing.durationSecs ?? 0)
  const [busy, setBusy] = useState(false)
  const isPlaying = playing.state === 'playing'
  const Icon = isPlaying ? IconPause : IconPlay
  const side = (label: string, run: () => void, name?: string): ReactElement => (
    <button type="button" aria-label={name} disabled={disabled} onClick={run} className={ROUND}>
      {label}
    </button>
  )
  /** Un saut déplace aussi la position qu'on attend encore. */
  const skip = (by: number): void => {
    ask((asked) => asked && { to: Math.max(0, asked.to + by), at: Date.now() })
    void sendPlayer(screen, 'seekDelta', by)
  }
  const zap = (action: 'previous' | 'next'): void => void sendPlayer(screen, action)
  const [before, after] = skipSteps(playing)
  return (
    <>
      {seekable && (
        <Slider
          label="Position dans la vidéo"
          value={position}
          max={duration}
          disabled={disabled}
          valueText={(at) => `${fmtTime(at)} sur ${fmtTime(duration)}`}
          onCommit={(to) => {
            ask({ to, at: Date.now() })
            void sendPlayer(screen, 'seek', to).then((sent) => sent || ask(null))
          }}
        >
          {(at) => (
            <p className="-mt-2 flex justify-between text-xs text-gray-400 tabular-nums">
              <span>{fmtTime(at)}</span>
              <span>−{fmtTime(duration - at)}</span>
            </p>
          )}
        </Slider>
      )}
      <div className="flex items-center justify-center gap-[26px]">
        {actions.includes('skip') && side(`−${-before} s`, () => skip(before))}
        {actions.includes('zap') && side('Préc.', () => zap('previous'), 'Chaîne précédente')}
        <button
          type="button"
          aria-label={isPlaying ? 'Pause' : 'Lecture'}
          disabled={disabled || busy}
          onClick={() => {
            setBusy(true)
            void sendPlayer(screen, 'toggle').finally(() => setBusy(false))
          }}
          className={cn(ROUND, 'size-[68px]! bg-accent! text-accent-fg active:bg-accent-hover!')}
        >
          <Icon size={24} />
        </button>
        {actions.includes('skip') && side(`+${after} s`, () => skip(after))}
        {actions.includes('zap') && side('Suiv.', () => zap('next'), 'Chaîne suivante')}
      </div>
    </>
  )
}

/** Une des touches sous le pavé. */
function Key({
  icon,
  disabled,
  expanded,
  onClick,
  children
}: {
  icon: ReactElement<SVGProps<SVGSVGElement>>
  disabled?: boolean
  expanded?: boolean
  onClick: () => void
  children: ReactNode
}): ReactElement {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        'flex min-h-14 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-[14px] bg-surface-raised text-xs text-gray-300 select-none active:bg-surface-overlay disabled:opacity-40',
        expanded && 'bg-surface-overlay text-gray-100'
      )}
    >
      {icon}
      {children}
    </button>
  )
}

/** Le texte à chercher sur l'écran piloté, saisi avec le clavier du téléphone. */
function Keyboard({
  screen,
  disabled,
  onDone
}: {
  screen: RemoteScreen
  disabled: boolean
  onDone: () => void
}): ReactElement {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const text = query.trim()
    if (!text || busy || disabled) return
    setBusy(true)
    try {
      await api.post('/api/tv-search', { query: text, target: screen })
      phoneStore.set({
        toast: `Recherche envoyée ${screen === 'samsung' ? 'à la TV' : 'au PC'}`
      })
      onDone()
    } catch (error) {
      setBusy(false)
      phoneStore.set({ toast: (error as Error).message })
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex min-h-[66px] items-center gap-2">
      {/* 16 px : en dessous, iOS zoome sur la page. */}
      <input
        autoFocus
        type="search"
        enterKeyHint="send"
        autoComplete="off"
        maxLength={120}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={`Texte à chercher ${onScreen(screen)}`}
        placeholder={`Chercher ${onScreen(screen)}…`}
        className="h-12 min-w-0 flex-1 rounded-xl bg-surface-overlay px-3.5 text-base"
      />
      <button
        type="submit"
        disabled={busy || disabled || !query.trim()}
        className="h-12 flex-none rounded-xl bg-accent px-4 font-bold text-accent-fg active:bg-accent-hover disabled:opacity-60"
      >
        Envoyer
      </button>
    </form>
  )
}

const keepVolume = (asked: { to: number }, announced: number): boolean => asked.to !== announced

/** Le volume du PC : la TV se règle avec sa télécommande. */
function Volume({ disabled }: { disabled: boolean }): ReactElement {
  const volume = usePhone((s) => Math.round(s.player?.volume ?? 100))
  const muted = usePhone((s) => s.player?.muted === true)
  const [shownVolume, ask] = useAsked(volume, keepVolume, VOLUME_HELD_MS)
  /** Pendant le glissement et au lâcher, dans l'ordre. */
  const [push] = useState(() =>
    createLatest(async (value: number) => {
      try {
        const reply = await api.post<{ player?: PlayerStatus }>('/api/player', {
          action: 'volume',
          value,
          target: 'pc'
        })
        if (reply.player) applyPlayer(reply.player)
      } catch (e) {
        phoneStore.set({ toast: (e as Error).message })
      }
    })
  )
  const step = (label: string, sign: string, by: number): ReactElement => (
    <IconButton
      label={label}
      disabled={disabled}
      onClick={() => {
        ask(null)
        void sendPlayer('pc', 'volumeDelta', by)
      }}
      className="bg-surface-raised text-xl font-bold"
    >
      {sign}
    </IconButton>
  )
  const Speaker = muted ? IconVolumeMute : IconVolume
  return (
    <div role="group" aria-label="Volume du PC" className="flex items-center gap-2">
      <IconButton
        label={muted ? 'Remettre le son' : 'Couper le son'}
        aria-pressed={muted}
        disabled={disabled}
        onClick={() => void sendPlayer('pc', 'mute')}
        className="bg-surface-raised"
      >
        <Speaker size={20} />
      </IconButton>
      {step('Baisser le volume', '−', -5)}
      <Slider
        label="Volume"
        value={shownVolume}
        max={100}
        disabled={disabled}
        valueText={(v) => `${v} %`}
        onDrag={push}
        onCommit={(to) => {
          ask({ to, at: Date.now() })
          push(to)
        }}
      />
      <span aria-hidden className="w-10 flex-none text-right text-xs text-gray-400 tabular-nums">
        {shownVolume} %
      </span>
      {step('Monter le volume', '+', 5)}
    </div>
  )
}

const WIDE =
  'flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-surface-overlay px-2 text-center text-sm font-semibold active:bg-gray-700 disabled:opacity-60'

function ContinueHere({
  screen,
  disabled
}: {
  screen: RemoteScreen
  disabled: boolean
}): ReactElement | null {
  const offered = usePhone((s) => canPlayHere(s) && continuePayload(s, screen) !== null)
  const [busy, setBusy] = useState(false)
  if (!offered) return null
  return (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={() => {
        setBusy(true)
        void continueOnPhone(screen).finally(() => setBusy(false))
      }}
      className={WIDE}
    >
      {busy ? <Spinner size={18} /> : <IconPhone size={18} />}
      Continuer ici
    </button>
  )
}

/** Deux appuis : un seul, dans le noir, ne coupe rien. */
function Stop({ screen, disabled }: { screen: RemoteScreen; disabled: boolean }): ReactElement {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), STOP_ARMED_MS)
    return () => clearTimeout(timer)
  }, [armed])
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        setArmed(!armed)
        if (armed) void sendPlayer(screen, 'stop')
      }}
      className={cn(WIDE, armed ? 'bg-red-700! text-white' : 'text-[#ff8fb0]')}
    >
      <IconStop size={18} />
      {armed ? 'Confirmer l’arrêt ?' : 'Arrêter'}
    </button>
  )
}
