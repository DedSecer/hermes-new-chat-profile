/**
 * Hermes Desktop plugin: profile-switcher
 *
 * Shows the CURRENT profile in the middle of a new chat's window, as a pill
 * outside the composer. Clicking it lists every profile the backend knows and
 * switches to the one you pick (which opens a fresh draft homed on that
 * profile's backend — the same door the sidebar's per-agent "+" uses).
 *
 * Plain ESM, loaded uncompiled by the desktop app: UI is jsx() calls, not JSX
 * syntax. Only `@hermes/plugin-sdk`, `react` and `react/jsx-runtime` resolve.
 */

import {
  AgentOrb,
  Codicon,
  cn,
  haptic,
  host,
  useComposerSession,
  usePluginI18n,
  useQuery,
  useValue
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'profile-switcher'
const DEFAULT_PROFILE = 'default'

// ── Pure helpers (exported so the test suite can exercise them) ─────────────

/** The live profile name, normalized: a blank/absent value is the root profile. */
export function resolveCurrentProfile(value) {
  const name = typeof value === 'string' ? value.trim() : ''

  return name || DEFAULT_PROFILE
}

/** Valid, de-duplicated profile rows out of whatever the RPC returned. */
export function normalizeProfiles(list) {
  const rows = []
  const seen = new Set()

  for (const entry of Array.isArray(list) ? list : []) {
    if (!entry || typeof entry !== 'object') {
      continue
    }

    const name = typeof entry.name === 'string' ? entry.name.trim() : ''

    if (!name || seen.has(name)) {
      continue
    }

    seen.add(name)
    rows.push({ ...entry, name })
  }

  return rows
}

/** What the pill and the rows print for a profile. */
export function profileLabel(profile) {
  const display = profile && typeof profile.display_name === 'string' ? profile.display_name.trim() : ''

  if (display) {
    return display
  }

  const name = profile && typeof profile.name === 'string' ? profile.name.trim() : ''

  if (!name) {
    return DEFAULT_PROFILE
  }

  // Matches core: the untouched root profile reads as "Hermes".
  return name === DEFAULT_PROFILE ? 'Hermes' : name
}

/** Secondary line: the profile's pinned model, when it has one. */
export function profileSubtitle(profile) {
  const model = profile && typeof profile.model === 'string' ? profile.model.trim() : ''

  return model
}

// The SDK exposes the profile catalog. The sidebar stores its drag order
// separately per machine, and can further group or pin visible rows.
function savedSidebarOrder(source, classic) {
  try {
    if (classic) {
      const order = JSON.parse(localStorage.getItem('hermes.desktop.profileOrder'))
      return [DEFAULT_PROFILE, ...(Array.isArray(order) ? order : [])]
    }
    const machine = source || 'local'
    const orders = JSON.parse(localStorage.getItem('hermes.desktop.portalSidebar.agentOrderByMachine.v1'))
    const names = []
    for (const key of orders?.[machine] ?? []) {
      const [connection, name] = JSON.parse(key)
      if ((connection || 'local') === machine) names.push(name)
    }
    return names
  } catch {
    return []
  }
}

function sidebarOrder(list, source, doc) {
  if (!doc) return []
  const classic = doc.documentElement.dataset.shell === 'classic'
  const saved = savedSidebarOrder(source, classic)
  const machines = doc.querySelectorAll('[data-slot="gateway-group"]')
  // Never take a same-named profile's position from a different machine.
  if (machines.length !== 1) return saved
  const labels = new Map()
  for (const profile of normalizeProfiles(list)) {
    for (const label of new Set([profile.name, profileLabel(profile), profile.bot_title?.trim()].filter(Boolean))) {
      labels.set(label, labels.has(label) ? null : profile.name)
    }
  }
  const visible = Array.from(machines[0].querySelectorAll('[data-slot="agent-heading"] .portal-agent-name'),
    node => labels.get(node.textContent.trim())).filter(Boolean)
  return [...visible, ...saved]
}

export function sortProfiles(list, order = []) {
  const rank = new Map([...new Set(order)].map((name, index) => [name, index]))
  const tail = rank.size
  return normalizeProfiles(list).sort((a, b) =>
    (rank.get(a.name) ?? tail) - (rank.get(b.name) ?? tail) ||
    (a.bot_title || profileLabel(a)).localeCompare(b.bot_title || profileLabel(b)) ||
    a.name.localeCompare(b.name))
}

/** Row view-models for the picker. */
export function profileRows(list, current, order) {
  const active = resolveCurrentProfile(current)

  return sortProfiles(list, order).map(profile => ({
    isCurrent: profile.name === active,
    label: profileLabel(profile),
    name: profile.name,
    subtitle: profileSubtitle(profile)
  }))
}

/** Only a sessionless composer needs the external draft control. */
export function shouldShowPill(session) {
  return !session?.sessionId?.trim()
}

/**
 * Which profile the empty chat belongs to: the focused chat's owner when the
 * app knows it, else the live gateway profile.
 */
export function pickProfile(focusedProfile, gatewayProfile) {
  const focused = typeof focusedProfile === 'string' ? focusedProfile.trim() : ''

  return resolveCurrentProfile(focused || gatewayProfile)
}

/** Switch to `name`: opens a fresh draft homed on that profile's backend. */
export async function switchToProfile(name, api) {
  const target = typeof name === 'string' ? name.trim() : ''

  if (!target) {
    return false
  }

  const gateway = api ?? host

  await gateway.newChat(target)

  return true
}

// ── UI ─────────────────────────────────────────────────────────────────────

function ProfileRow({ isCurrent, label, subtitle, profile, onSelect, disabled }) {
  return jsxs('button', {
    className: cn(
      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
      'hover:bg-(--chrome-action-hover) focus-visible:bg-(--chrome-action-hover) focus-visible:outline-hidden',
      'disabled:pointer-events-none disabled:opacity-50'
    ),
    type: 'button',
    disabled,
    onClick: () => onSelect(),
    children: [
      jsx(AgentOrb, { profile, size: 18 }),
      jsxs('span', {
        className: 'flex min-w-0 flex-1 flex-col',
        children: [
          jsx('span', { className: 'truncate text-(--ui-text-primary)', children: label }),
          subtitle
            ? jsx('span', { className: 'truncate text-[0.6875rem] text-(--ui-text-tertiary)', children: subtitle })
            : null
        ]
      }),
      isCurrent
        ? jsx(Codicon, { className: 'text-(--ui-accent)', name: 'check', size: 13 })
        : jsx(Codicon, { className: 'text-(--ui-text-quaternary)', name: 'arrow-swap', size: 13 })
    ]
  })
}

function ProfilePill() {
  const t = usePluginI18n(ID)
  const gatewayProfile = useValue(host.state.profile)
  const focusedProfile = useValue(host.state.focusedSessionProfile ?? host.state.profile)
  const listId = useId()
  const root = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState('')

  // Desktop can move focus back to the editor while the pointer travels.
  // Dismiss on explicit input so that focus changes don't interrupt a pick.
  useEffect(() => {
    if (!open) return
    const element = root.current
    const doc = element.ownerDocument
    function onPointerDown(event) {
      if (!event.composedPath().includes(element)) setOpen(false)
    }
    function onKeyDown(event) {
      if (event.key !== 'Escape' || event.isComposing) return
      event.stopPropagation()
      event.preventDefault()
      setOpen(false)
      trigger.current?.focus({ preventScroll: true })
    }
    doc.addEventListener('pointerdown', onPointerDown, true)
    doc.addEventListener('keydown', onKeyDown, true)
    return () => {
      doc.removeEventListener('pointerdown', onPointerDown, true)
      doc.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const source = useValue(host.state.connectionId)
  const profilesQuery = useQuery({
    queryFn: () => host.profiles.list(),
    queryKey: [ID, 'profiles', source, gatewayProfile],
    enabled: open,
    staleTime: 0
  })

  const pick = useCallback(
    async name => {
      setOpen(false)
      setPending(name)
      haptic('tap')

      try {
        const switched = await switchToProfile(name)

        if (!switched) {
          host.notify({ kind: 'warning', message: t('emptyTarget') })
        }
      } catch (error) {
        host.notifyError(error, t('switchFailed', name))
      } finally {
        setPending('')
      }
    },
    [t]
  )

  const current = pickProfile(focusedProfile, gatewayProfile)
  const profiles = profilesQuery.data?.profiles
  const order = open ? sidebarOrder(profiles, source, root.current?.ownerDocument) : []
  const rows = profileRows(profiles, current, order)
  const switching = Boolean(pending)

  return jsxs('div', {
    style: { display: 'grid', justifyItems: 'center', width: '100%', gap: 4, paddingBlock: 4 },
    ref: root,
    children: [
      jsxs('button', {
        type: 'button', ref: trigger, disabled: switching,
        'aria-expanded': open, 'aria-controls': open ? listId : undefined,
        'aria-label': t('pillAria', current), onClick: () => setOpen(!open),
        className: 'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm hover:bg-(--chrome-action-hover)',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [jsx(AgentOrb, { profile: current, size: 16 }), 'Profile', jsx('strong', { children: current }), jsx(Codicon, { name: open ? 'chevron-up' : 'chevron-down', size: 12 })]
      }),
      open && jsx('div', {
        id: listId, role: 'group', 'aria-label': t('pickerTitle'),
        style: { width: 'min(100%, 18rem)', maxHeight: 'min(12rem, 28vh)', overflowY: 'auto', padding: 4, border: '1px solid var(--ui-stroke-secondary)', borderRadius: 8, background: 'var(--ui-bg-elevated)' },
        children: profilesQuery.isError ? jsx('button', { type: 'button', onClick: () => profilesQuery.refetch(), children: t('loadFailed') })
          : profilesQuery.isPending ? t('loading') : rows.length === 0 ? t('empty')
          : rows.map(row => jsx(ProfileRow, {
            disabled: switching || row.isCurrent, isCurrent: row.isCurrent,
            profile: row.name, label: row.name, subtitle: row.subtitle,
            onSelect: () => pick(row.name)
          }, row.name))
      })
    ]
  })
}

// Only composer.top receives the local draft context. Its stylesheet marks
// that dock without putting a visible or focusable control inside the card.
const draftMarker = 'data-profile-switcher-draft'
const externalRow = 'profile-switcher-external-row'
const revealDraftRow = `[data-slot="composer-dock"]:has([${draftMarker}]) .${externalRow} { display: block !important; }`

function DraftMarker() {
  return shouldShowPill(useComposerSession())
    ? jsx('style', { [draftMarker]: '', children: revealDraftRow })
    : null
}

function ExternalDraftRow() {
  // An established primary chat already has its own transcript slot. In a
  // split layout the dock-local marker also excludes every bound session tile.
  if (useValue(host.state.activeSessionId)) return null
  return jsx('div', {
    className: externalRow,
    style: { display: 'none', paddingBlockStart: 8 },
    children: jsx(ProfilePill, {})
  })
}

export default {
  id: ID,
  name: 'Profile Switcher',
  register(ctx) {
    ctx.i18n.register({
      en: {
        emptyTarget: 'Pick a profile first.',
        loadFailed: 'Could not load profiles. Retry',
        empty: 'No profiles available',
        loading: 'Loading profiles…',
        pickerFooter: 'Switching opens a new chat in that agent.',
        pickerTitle: 'Profiles',
        pillAria: args => `Current agent: ${args}. Click to switch.`,
        pillTip: 'This chat is homed on this agent. Click to switch.',
        switchFailed: args => `Could not switch to ${args}.`,
        switchHint: 'switch',
        switching: 'switching…'
      },
      zh: {
        emptyTarget: '请先选择一个 profile。',
        loadFailed: '加载失败，点击重试',
        empty: '没有可用的 profile',
        loading: '正在加载 profile…',
        pickerFooter: '切换会在该 agent 下新建一个对话。',
        pickerTitle: 'Profile 列表',
        pillAria: args => `当前 profile：${args}，点击切换`,
        pillTip: '当前对话属于这个 profile，点击可切换',
        switchFailed: args => `切换到 ${args} 失败。`,
        switchHint: '切换',
        switching: '切换中…'
      }
    })

    ctx.register({
      area: 'chat.empty',
      id: 'empty-picker',
      data: { render: () => jsx(ProfilePill, {}) }
    })

    ctx.register({
      area: 'composer.top',
      id: 'draft-marker',
      render: DraftMarker
    })
    ctx.register({ area: 'composer.underside', id: 'external-draft-picker', render: ExternalDraftRow })
  }
}