/**
 * Hermes Desktop plugin: new-chat-profile
 *
 * Shows the current profile in the middle of a new chat window, outside the
 * composer card. Clicking it lists every profile the connected backend knows
 * and switches to the one you pick (opening a fresh draft homed on that
 * profile's backend).
 *
 * Plain ESM, loaded uncompiled by the desktop app: UI is jsx() calls, not JSX
 * syntax. Only `@hermes/plugin-sdk`, `react` and `react/jsx-runtime` resolve.
 */

import {
  AgentOrb,
  CHAT_EMPTY_AREA,
  COMPOSER_AREAS,
  Codicon,
  cn,
  haptic,
  host,
  usePluginI18n,
  useQuery,
  useValue
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'new-chat-profile'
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

/** What a profile is human-labeled as for display sorting. */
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

/** Stable alphabetical order by display label, independent of which profile is active. */
export function sortProfiles(list) {
  return normalizeProfiles(list).sort(
    (a, b) =>
      (a.bot_title || profileLabel(a)).localeCompare(b.bot_title || profileLabel(b)) ||
      a.name.localeCompare(b.name)
  )
}

/** Row view-models for the picker. */
export function profileRows(list, current) {
  const active = resolveCurrentProfile(current)

  return sortProfiles(list).map(profile => ({
    isCurrent: profile.name === active,
    label: profileLabel(profile),
    name: profile.name,
    subtitle: profileSubtitle(profile)
  }))
}

/** Only a sessionless draft needs the underside control below the composer. */
export function shouldShowDraftPill(activeSessionId, focusedSessionId, focusedStoredSessionId) {
  const active = typeof activeSessionId === 'string' ? activeSessionId.trim() : ''
  const focused = typeof focusedSessionId === 'string' ? focusedSessionId.trim() : ''
  const stored = typeof focusedStoredSessionId === 'string' ? focusedStoredSessionId.trim() : ''

  return !active && !focused && !stored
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
  // Dismiss on explicit input so focus changes don't interrupt a pick.
  useEffect(() => {
    if (!open) return
    const element = root.current
    const doc = element?.ownerDocument
    if (!element || !doc) return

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
  const rows = profileRows(profilesQuery.data?.profiles, current)
  const switching = Boolean(pending)

  return jsxs('div', {
    style: { display: 'grid', justifyItems: 'center', width: '100%', gap: 4, paddingBlock: 4 },
    ref: root,
    children: [
      jsxs('button', {
        type: 'button',
        ref: trigger,
        disabled: switching,
        'aria-expanded': open,
        'aria-controls': open ? listId : undefined,
        'aria-label': t('pillAria', current),
        onClick: () => setOpen(!open),
        className: 'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm hover:bg-(--chrome-action-hover)',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [
          jsx(AgentOrb, { profile: current, size: 16 }),
          'Profile',
          jsx('strong', { children: current }),
          jsx(Codicon, { name: open ? 'chevron-up' : 'chevron-down', size: 12 })
        ]
      }),
      open &&
        jsx('div', {
          id: listId,
          role: 'group',
          'aria-label': t('pickerTitle'),
          style: {
            width: 'min(100%, 18rem)',
            maxHeight: 'min(12rem, 28vh)',
            overflowY: 'auto',
            padding: 4,
            border: '1px solid var(--ui-stroke-secondary)',
            borderRadius: 8,
            background: 'var(--ui-bg-elevated)'
          },
          children: profilesQuery.isError
            ? jsx('button', { type: 'button', onClick: () => profilesQuery.refetch(), children: t('loadFailed') })
            : profilesQuery.isPending
              ? t('loading')
              : rows.length === 0
                ? t('empty')
                : rows.map(row =>
                    jsx(
                      ProfileRow,
                      {
                        disabled: switching || row.isCurrent,
                        isCurrent: row.isCurrent,
                        profile: row.name,
                        label: row.name,
                        subtitle: row.subtitle,
                        onSelect: () => pick(row.name)
                      },
                      row.name
                    )
                  )
        })
    ]
  })
}

function ExternalDraftRow() {
  const activeSessionId = useValue(host.state.activeSessionId)
  const focusedSessionId = useValue(host.state.focusedSessionId ?? host.state.activeSessionId)
  const focusedStoredSessionId = useValue(host.state.focusedStoredSessionId ?? host.state.activeSessionId)

  if (!shouldShowDraftPill(activeSessionId, focusedSessionId, focusedStoredSessionId)) {
    return null
  }

  return jsx('div', {
    style: { paddingBlockStart: 8 },
    children: jsx(ProfilePill, {})
  })
}

export default {
  id: ID,
  name: 'New Chat Profile',
  register(ctx) {
    ctx.i18n.register({
      en: {
        emptyTarget: 'Pick a profile first.',
        loadFailed: 'Could not load profiles. Retry',
        empty: 'No profiles available',
        loading: 'Loading profiles…',
        pickerTitle: 'Profiles',
        pillAria: args => `Current profile: ${args}. Click to switch.`,
        switchFailed: args => `Could not switch to ${args}.`
      },
      zh: {
        emptyTarget: '请先选择一个 profile。',
        loadFailed: '加载失败，点击重试',
        empty: '没有可用的 profile',
        loading: '正在加载 profile…',
        pickerTitle: 'Profile 列表',
        pillAria: args => `当前 profile：${args}，点击切换`,
        switchFailed: args => `切换到 ${args} 失败。`
      }
    })

    ctx.register({
      area: CHAT_EMPTY_AREA,
      id: 'empty-picker',
      data: { render: () => jsx(ProfilePill, {}) }
    })

    ctx.register({
      area: COMPOSER_AREAS.underside,
      id: 'external-draft-picker',
      render: ExternalDraftRow
    })
  }
}
