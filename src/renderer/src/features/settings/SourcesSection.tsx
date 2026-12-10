/**
 * Réglages › Connexion: the list of IPTV sources (Xtream Codes or M3U
 * playlists) — add, rename / edit, delete (confirmed), test, set active.
 * Secrets are typed here and sent once; the main process encrypts them and
 * only ever returns masked, non-secret summaries.
 */

import { useCallback, useState, type FormEvent, type ReactElement } from 'react'
import type {
  ConnectionTestResult,
  IptvSourceSummary,
  M3uInputKind,
  SourceType
} from '@shared/index'
import { api, describeError, unwrap } from '../../lib/ipc'
import { SOURCE_TYPE_LABEL, useSources } from '../../lib/sources'
import { Badge, Button, Field, FocusButton, IconFolder, TextInput } from '../../components/ui'
import { formatDateFromEpochSecs } from '../../lib/format'

const STATUS_LABELS: Record<
  ConnectionTestResult['status'],
  { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }
> = {
  active: { label: 'Compte actif', tone: 'success' },
  expired: { label: 'Abonnement expiré', tone: 'danger' },
  banned: { label: 'Compte banni', tone: 'danger' },
  disabled: { label: 'Compte désactivé', tone: 'danger' },
  unknown: { label: 'Statut inconnu', tone: 'neutral' }
}

type Editing = { mode: 'add' } | { mode: 'edit'; source: IptvSourceSummary }

export function SourcesSection({
  onSourcesEdited
}: {
  /** A source was added / edited / deleted (refresh the credentials status). */
  onSourcesEdited?: () => void
}): ReactElement {
  const { state, active, activate, apply, switchingTo } = useSources()
  const [editing, setEditing] = useState<Editing | null>(
    state.sources.length === 0 ? { mode: 'add' } : null
  )
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [testing, setTesting] = useState<string | null>(null)
  const [tests, setTests] = useState<Record<string, ConnectionTestResult | { error: string }>>({})
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const handleTest = useCallback(async (id: string) => {
    setTesting(id)
    setTests((t) => {
      const next = { ...t }
      delete next[id]
      return next
    })
    try {
      const res = unwrap(await api().sources.test(id))
      setTests((t) => ({ ...t, [id]: res }))
    } catch (err) {
      setTests((t) => ({ ...t, [id]: { error: describeError(err) } }))
    } finally {
      setTesting(null)
    }
  }, [])

  const handleDelete = useCallback(
    async (id: string) => {
      setDeleting(true)
      setMessage(null)
      try {
        const name = state.sources.find((s) => s.id === id)?.name ?? 'Source'
        apply(unwrap(await api().sources.remove(id)))
        setConfirmDelete(null)
        setMessage({ tone: 'ok', text: `« ${name} » supprimée.` })
        onSourcesEdited?.()
      } catch (err) {
        setMessage({ tone: 'error', text: describeError(err) })
      } finally {
        setDeleting(false)
      }
    },
    [state.sources, apply, onSourcesEdited]
  )

  return (
    <section className="rounded-2xl border border-gray-800 bg-surface-raised p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-medium text-gray-100">Sources IPTV</h2>
          <p className="mt-1 max-w-xl text-xs text-gray-500">
            Une seule source est active à la fois (1 connexion). Chaque source garde son propre
            catalogue, son historique et ses favoris ; les fichiers téléchargés restent dans la
            Bibliothèque. Mots de passe et URLs sont chiffrés localement (safeStorage).
          </p>
        </div>
        {!editing && (
          <Button
            variant="primary"
            focusKey="sources-add"
            onClick={() => {
              setMessage(null)
              setEditing({ mode: 'add' })
            }}
          >
            Ajouter une source
          </Button>
        )}
      </div>

      {!state.encryptionAvailable && (
        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Le chiffrement OS n’est pas disponible sur cette machine — les identifiants et URLs
          distantes ne pourront pas être stockés de façon sécurisée.
        </div>
      )}
      {state.devEnvFallback && (
        <p className="mt-3 rounded-lg border border-white/10 bg-surface-sunken px-3 py-2 text-xs text-gray-400">
          Mode développement : aucune source enregistrée, les identifiants du fichier .env sont
          utilisés.
        </p>
      )}

      {message && (
        <p
          className={
            'mt-3 text-sm ' + (message.tone === 'ok' ? 'text-emerald-300' : 'text-red-300')
          }
        >
          {message.text}
        </p>
      )}

      {editing && (
        <SourceEditor
          key={editing.mode === 'edit' ? editing.source.id : 'add'}
          editing={editing}
          canCancel={state.sources.length > 0}
          onCancel={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null)
            setMessage({ tone: 'ok', text })
            onSourcesEdited?.()
          }}
        />
      )}

      {state.sources.length > 0 && (
        <ul className="mt-5 space-y-3" aria-label="Sources configurées">
          {state.sources.map((s) => {
            const isActive = s.id === active?.id
            const test = tests[s.id]
            return (
              <li
                key={s.id}
                className={
                  'rounded-xl border p-4 ' +
                  (isActive
                    ? 'border-accent/40 bg-accent/[0.06]'
                    : 'border-white/10 bg-surface-sunken')
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white">{s.name}</span>
                      <Badge tone="neutral">{SOURCE_TYPE_LABEL[s.type]}</Badge>
                      {isActive && <Badge tone="success">Active</Badge>}
                    </div>
                    <p className="mt-1 truncate text-xs text-gray-400">
                      {s.displayLocation ?? '—'}
                      {s.username ? ` · ${s.username}` : ''}
                      {s.type === 'm3u' && s.displayEpgUrl ? ' · guide XMLTV' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isActive && (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={switchingTo === s.id}
                        disabled={switchingTo !== null}
                        onClick={() => activate(s.id, { returnTo: 'settings' })}
                      >
                        Activer
                      </Button>
                    )}
                    <Button
                      size="sm"
                      loading={testing === s.id}
                      onClick={() => void handleTest(s.id)}
                    >
                      Tester
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setMessage(null)
                        setEditing({ mode: 'edit', source: s })
                      }}
                    >
                      Modifier
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Supprimer la source ${s.name}`}
                      onClick={() => {
                        setMessage(null)
                        setConfirmDelete(s.id)
                      }}
                    >
                      Supprimer
                    </Button>
                  </div>
                </div>

                {confirmDelete === s.id && (
                  <DeleteConfirm
                    source={s}
                    isActive={isActive}
                    blocked={isActive && state.sources.length > 1}
                    deleting={deleting}
                    onCancel={() => setConfirmDelete(null)}
                    onConfirm={() => void handleDelete(s.id)}
                  />
                )}

                {test && <TestResultView result={test} />}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function DeleteConfirm({
  source,
  isActive,
  blocked,
  deleting,
  onCancel,
  onConfirm
}: {
  source: IptvSourceSummary
  isActive: boolean
  /** Active source while others exist: activate another one first. */
  blocked: boolean
  deleting: boolean
  onCancel: () => void
  onConfirm: () => void
}): ReactElement {
  return (
    <div
      className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3"
      role="alertdialog"
      aria-label={`Supprimer la source ${source.name}`}
    >
      {blocked ? (
        <p className="text-sm text-red-200">
          « {source.name} » est la source active : activez d’abord une autre source pour pouvoir la
          supprimer.
        </p>
      ) : (
        <p className="text-sm text-red-200">
          Supprimer « {source.name} » ? Son catalogue, son historique, ses favoris et ses rappels
          seront effacés. Les fichiers téléchargés restent dans la Bibliothèque.
          {isActive && ' La lecture ou le téléchargement en cours sera arrêté.'}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          focusKey={`source-delete-cancel-${source.id}`}
          onClick={onCancel}
        >
          {blocked ? 'Fermer' : 'Annuler'}
        </Button>
        {!blocked && (
          <Button size="sm" variant="danger" loading={deleting} onClick={onConfirm}>
            Supprimer définitivement
          </Button>
        )}
      </div>
    </div>
  )
}

function TestResultView({
  result
}: {
  result: ConnectionTestResult | { error: string }
}): ReactElement {
  if ('error' in result) {
    return <p className="mt-3 text-sm text-red-300">{result.error}</p>
  }
  if (result.m3uSummary) {
    const m = result.m3uSummary
    return (
      <div className="mt-3 space-y-2 text-sm">
        <div className="flex items-center gap-2">
          <Badge tone="success">Playlist M3U valide</Badge>
          {m.hasEpgUrl && <Badge tone="neutral">Guide XMLTV</Badge>}
        </div>
        <p className="text-xs text-gray-400">
          {m.live} chaînes · {m.movies} films · {m.series} séries · {m.total} flux au total
        </p>
      </div>
    )
  }
  const info = STATUS_LABELS[result.status]
  return (
    <div className="mt-3 space-y-2 text-sm">
      <div className="flex items-center gap-2">
        <Badge tone={info.tone}>{info.label}</Badge>
        {result.isTrial && <Badge tone="warning">Essai</Badge>}
      </div>
      <p className="text-xs text-gray-400">
        Expiration :{' '}
        {result.expiresAt == null
          ? 'illimité / inconnu'
          : formatDateFromEpochSecs(result.expiresAt)}{' '}
        · Connexions : {result.activeConnections ?? '—'} / {result.maxConnections ?? '—'}
      </p>
    </div>
  )
}

function SourceEditor({
  editing,
  canCancel,
  onCancel,
  onSaved
}: {
  editing: Editing
  canCancel: boolean
  onCancel: () => void
  onSaved: (message: string) => void
}): ReactElement {
  const { apply } = useSources()
  const existing = editing.mode === 'edit' ? editing.source : null
  const [type, setType] = useState<SourceType>(existing?.type ?? 'xtream')
  const [name, setName] = useState(existing?.name ?? '')
  const [baseUrl, setBaseUrl] = useState(
    existing?.type === 'xtream' ? (existing.displayLocation ?? '') : ''
  )
  const [username, setUsername] = useState(existing?.username ?? '')
  const [password, setPassword] = useState('')
  const [m3uKind, setM3uKind] = useState<M3uInputKind>(existing?.m3uInputKind ?? 'url')
  const [m3uUrl, setM3uUrl] = useState('')
  const [m3uFile, setM3uFile] = useState(
    existing?.m3uInputKind === 'file' ? (existing.displayLocation ?? '') : ''
  )
  const [epgUrl, setEpgUrl] = useState('')
  const [removeEpg, setRemoveEpg] = useState(false)
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const storedUrlKept =
    existing?.type === 'm3u' && existing.m3uInputKind === 'url' && m3uKind === 'url'

  const pickFile = useCallback(async () => {
    setPicking(true)
    setError(null)
    try {
      const { path } = unwrap(await api().connection.pickM3uFile())
      if (path) setM3uFile(path)
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPicking(false)
    }
  }, [])

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    const cleanName = name.trim()
    if (existing && !cleanName) {
      setError('Donnez un nom à la source.')
      return
    }
    const location = m3uKind === 'url' ? m3uUrl.trim() : m3uFile.trim()
    if (type === 'm3u' && !location && !storedUrlKept) {
      setError(
        m3uKind === 'url'
          ? 'Saisissez l’URL de la playlist M3U.'
          : 'Sélectionnez un fichier .m3u ou .m3u8 local.'
      )
      return
    }
    const xtream =
      type === 'xtream'
        ? {
            baseUrl: baseUrl.trim().replace(/\/+$/, ''),
            username: username.trim(),
            ...(password ? { password } : {})
          }
        : undefined
    const epg = epgUrl.trim()
    const m3u =
      type === 'm3u'
        ? {
            inputKind: m3uKind,
            ...(location ? { location } : {}),
            ...(epg ? { epgUrl: epg } : removeEpg ? { epgUrl: null } : {})
          }
        : undefined
    setSaving(true)
    try {
      if (existing) {
        apply(
          unwrap(
            await api().sources.update({
              id: existing.id,
              name: cleanName,
              ...(xtream ? { xtream } : {}),
              ...(m3u ? { m3u } : {})
            })
          )
        )
        onSaved(`« ${cleanName} » enregistrée.`)
      } else {
        const state = unwrap(
          await api().sources.add({
            type,
            ...(cleanName ? { name: cleanName } : {}),
            ...(xtream ? { xtream } : {}),
            ...(m3u ? { m3u } : {})
          })
        )
        apply(state)
        const added = state.sources[state.sources.length - 1]
        onSaved(
          state.activeId === added?.id
            ? `« ${added?.name ?? 'Source'} » ajoutée et activée.`
            : `« ${added?.name ?? 'Source'} » ajoutée. Activez-la ici ou depuis la barre latérale.`
        )
      }
    } catch (err) {
      setError(describeError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className="mt-5 space-y-4 rounded-xl border border-white/10 bg-surface-sunken p-4"
      onSubmit={(e) => void submit(e)}
      aria-label={existing ? `Modifier la source ${existing.name}` : 'Nouvelle source'}
    >
      <h3 className="text-sm font-semibold text-gray-100">
        {existing ? `Modifier « ${existing.name} »` : 'Nouvelle source'}
      </h3>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Nom"
          hint={existing ? undefined : 'Optionnel : par défaut le nom du serveur.'}
        >
          <TextInput
            autoComplete="off"
            placeholder="Ex. Salon, Abonnement sport…"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {!existing && (
          <Field label="Type">
            <div className="inline-flex rounded-lg border border-white/10 bg-surface p-1">
              {(['xtream', 'm3u'] as const).map((k) => (
                <FocusButton
                  key={k}
                  type="button"
                  onClick={() => setType(k)}
                  className={
                    'rounded-md px-3 py-1.5 text-xs font-medium transition-colors ' +
                    (type === k
                      ? 'bg-accent text-accent-fg'
                      : 'text-gray-300 hover:bg-white/[0.08]')
                  }
                  aria-pressed={type === k}
                >
                  {SOURCE_TYPE_LABEL[k]}
                </FocusButton>
              ))}
            </div>
          </Field>
        )}
      </div>

      {type === 'xtream' ? (
        <>
          <Field label="URL de base" hint="Ex. http://mon-panel.exemple:8080 (sans barre finale)">
            <TextInput
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="http://exemple.com:8080"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Identifiant">
              <TextInput
                autoComplete="off"
                placeholder="utilisateur"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </Field>
            <Field
              label="Mot de passe"
              hint={
                existing ? 'Laissez vide pour conserver le mot de passe enregistré.' : undefined
              }
            >
              <TextInput
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!existing}
              />
            </Field>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-gray-400">Type de playlist :</span>
            {(['url', 'file'] as const).map((k) => (
              <FocusButton
                key={k}
                type="button"
                onClick={() => setM3uKind(k)}
                className={
                  'rounded-md px-2.5 py-1 text-xs transition-colors ' +
                  (m3uKind === k
                    ? 'bg-accent/20 font-medium text-accent-hover'
                    : 'bg-white/[0.06] text-gray-300 hover:bg-white/[0.12]')
                }
                aria-pressed={m3uKind === k}
              >
                {k === 'url' ? 'URL distante' : 'Fichier local (.m3u / .m3u8)'}
              </FocusButton>
            ))}
          </div>
          {m3uKind === 'url' ? (
            <Field
              label="URL de la playlist M3U / M3U8"
              hint={
                storedUrlKept
                  ? `Enregistrée (chiffrée) : ${existing?.displayLocation ?? '…'} — laissez vide pour la conserver.`
                  : 'Ex. https://exemple.com/playlist.m3u8 (détection auto Direct / Films / Séries).'
              }
            >
              <TextInput
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://exemple.com/playlist.m3u8"
                value={m3uUrl}
                onChange={(e) => setM3uUrl(e.target.value)}
                required={!storedUrlKept}
              />
            </Field>
          ) : (
            <Field
              label="Fichier M3U / M3U8 local"
              hint="Sélectionnez un fichier sur cet ordinateur."
            >
              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 truncate rounded-lg border border-white/10 bg-surface px-3 py-2 text-sm text-gray-300">
                  {m3uFile || 'Aucun fichier sélectionné'}
                </code>
                <Button
                  type="button"
                  icon={<IconFolder size={16} />}
                  onClick={() => void pickFile()}
                  loading={picking}
                >
                  Choisir…
                </Button>
              </div>
            </Field>
          )}
          <Field
            label="URL du guide EPG XMLTV (optionnel)"
            hint={
              existing?.displayEpgUrl && !removeEpg
                ? `Guide configuré (chiffré) : ${existing.displayEpgUrl} — laissez vide pour le conserver.`
                : 'Supporte .xml et .xml.gz. Si vide, l’attribut url-tvg de la playlist est utilisé.'
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              <TextInput
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://exemple.com/epg.xml.gz"
                value={epgUrl}
                onChange={(e) => setEpgUrl(e.target.value)}
              />
              {existing?.displayEpgUrl && !removeEpg && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setRemoveEpg(true)}>
                  Retirer le guide
                </Button>
              )}
            </div>
          </Field>
        </>
      )}

      {error && <p className="text-sm text-red-300">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={saving}>
          {existing ? 'Enregistrer' : 'Ajouter la source'}
        </Button>
        {canCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
        )}
      </div>
    </form>
  )
}
