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
  CHAT_OVERLAY_AREA,
  Codicon,
  cn,
  haptic,
  host,
  useChatOverlay,
  usePluginI18n,
  useQuery,
  useValue
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'new-chat-profile'
const DEFAULT_PROFILE = 'default'
const HOME_PROJECT_ID = '__home__'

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

/** Valid project rows from the active gateway's project tree response. */
export function normalizeProjects(result) {
  const rows = Array.isArray(result?.projects) ? result.projects : []
  const seen = new Set()

  return rows.flatMap(project => {
    if (!project || typeof project !== 'object') return []

    const id = typeof project.id === 'string' ? project.id.trim() : ''
    const name = typeof project.name === 'string' ? project.name.trim() : ''
    const label = typeof project.label === 'string' ? project.label.trim() : ''
    const folderPath = Array.isArray(project.folders) ? project.folders.find(folder => typeof folder?.path === 'string')?.path : ''
    const repoPath = Array.isArray(project.repos) ? project.repos.find(repo => typeof repo?.path === 'string')?.path : ''
    const path = typeof project.primary_path === 'string'
      ? project.primary_path.trim()
      : typeof project.path === 'string'
        ? project.path.trim()
        : typeof folderPath === 'string'
          ? folderPath.trim()
          : typeof repoPath === 'string'
            ? repoPath.trim()
            : ''

    if (!id || seen.has(id)) return []

    seen.add(id)
    return [{ id, label: label || name || id, path }]
  })
}

/** Stable project order for the workspace picker. */
export function sortProjects(result) {
  return normalizeProjects(result).sort(
    (a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id)
  )
}

/** Resolve a project row to the explicit cwd used for a new session. */
export function projectCwd(project) {
  if (!project || project.id === HOME_PROJECT_ID) return ''

  return typeof project.path === 'string' ? project.path.trim() : ''
}

/** Create a fresh session at the selected project path. */
export async function startProjectChat(project, profile, api) {
  const target = project && typeof project === 'object' ? project : null
  const cwd = projectCwd(target)

  if (!target || (!cwd && target.id !== HOME_PROJECT_ID)) return false

  const gateway = api ?? host
  const params = cwd ? { cwd, cwd_explicit: true } : {}
  let result

  try {
    result = await gateway.request('session.create', params)
  } catch (error) {
    const message = String(error?.message ?? error ?? '')

    if (!params.cwd_explicit || !message.includes('invalid params for session.create: cwd_explicit:')) {
      throw error
    }

    const { cwd_explicit: _dropped, ...compatible } = params
    result = await gateway.request('session.create', compatible)
  }

  const sessionId = result?.stored_session_id || result?.session_key || result?.session_id

  if (!sessionId || typeof gateway.openSession !== 'function') {
    throw new Error('Project session creation did not return a session id.')
  }

  await gateway.openSession(sessionId, {
    profile: resolveCurrentProfile(profile),
    intent: 'in-place',
    keepAllProfilesScope: false
  })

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

function ProjectRow({ isCurrent, label, path, onSelect, disabled }) {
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
      jsx(Codicon, { className: 'text-(--ui-text-tertiary)', name: 'folder', size: 16 }),
      jsxs('span', {
        className: 'flex min-w-0 flex-1 flex-col',
        children: [
          jsx('span', { className: 'truncate text-(--ui-text-primary)', children: label }),
          path ? jsx('span', { className: 'truncate text-[0.6875rem] text-(--ui-text-tertiary)', children: path }) : null
        ]
      }),
      isCurrent
        ? jsx(Codicon, { className: 'text-(--ui-accent)', name: 'check', size: 13 })
        : jsx(Codicon, { className: 'text-(--ui-text-quaternary)', name: 'arrow-swap', size: 13 })
    ]
  })
}

function ProjectPill({ profile }) {
  const t = usePluginI18n(ID)
  const gatewayProfile = useValue(host.state.gatewayProfile ?? host.state.profile)
  const focusedProfile = useValue(host.state.focusedSessionProfile ?? host.state.profile)
  const targetProfile = profile || pickProfile(focusedProfile, gatewayProfile)
  const cwd = useValue(host.state.cwd)
  const listId = useId()
  const root = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState('')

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
  const projectsQuery = useQuery({
    queryFn: async () => {
      if (typeof host.profileRoutes !== 'function' || typeof host.requestProfile !== 'function') {
        return host.request('projects.tree', { preview_limit: 1 })
      }

      const routes = await host.profileRoutes(source)
      const route = routes.find(item => item.profile === gatewayProfile) || routes.find(item => item.profile === 'default')

      if (!route) {
        throw new Error(`No route available for profile "${gatewayProfile}".`)
      }

      return host.requestProfile(route, 'projects.tree', { preview_limit: 1 })
    },
    queryKey: [ID, 'projects', source, gatewayProfile],
    enabled: open,
    staleTime: 0
  })
  const rows = [{ id: HOME_PROJECT_ID, label: t('homeProject'), path: '' }, ...sortProjects(projectsQuery.data)]
  const current = typeof cwd === 'string' ? cwd.trim() : ''
  const currentProject = rows.find(row => row.path && row.path === current)
  const currentLabel = currentProject?.label || (current ? current.split(/[\\/]/).filter(Boolean).pop() : t('homeProject'))
  const switching = Boolean(pending)

  const pick = useCallback(
    async project => {
      setOpen(false)
      setPending(project.id)
      haptic('tap')

      try {
        const started = await startProjectChat(project, targetProfile)
        if (!started) host.notify({ kind: 'warning', message: t('emptyProject') })
      } catch (error) {
        host.notifyError(error, t('projectFailed', project.label))
      } finally {
        setPending('')
      }
    },
    [targetProfile, t]
  )

  return jsxs('div', {
    style: { position: 'relative', display: 'grid', justifyItems: 'center', width: 'auto', gap: 4, paddingBlock: 4 },
    ref: root,
    children: [
      jsxs('button', {
        type: 'button',
        ref: trigger,
        disabled: switching,
        'aria-expanded': open,
        'aria-controls': open ? listId : undefined,
        'aria-label': t('projectAria', currentLabel),
        onClick: () => setOpen(!open),
        className: 'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm hover:bg-(--chrome-action-hover)',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [
          jsx(Codicon, { name: 'folder', size: 15 }),
          'Project',
          jsx('strong', { children: currentLabel }),
          jsx(Codicon, { name: open ? 'chevron-down' : 'chevron-up', size: 12 })
        ]
      }),
      open && jsx('div', {
        id: listId,
        role: 'group',
        'aria-label': t('projectPickerTitle'),
        style: {
          position: 'absolute',
          zIndex: 10,
          left: 0,
          bottom: 'calc(100% - 1px)',
          width: 'min(22rem, 80vw)',
          maxHeight: 'min(14rem, 32vh)',
          overflowY: 'auto',
          padding: 4,
          border: '1px solid var(--ui-stroke-secondary)',
          borderRadius: 8,
          background: 'var(--ui-bg-elevated)',
          boxShadow: '0 8px 24px color-mix(in srgb, var(--ui-bg-base) 35%, transparent)'
        },
        children: projectsQuery.isError
          ? jsx('button', { type: 'button', onClick: () => projectsQuery.refetch(), children: t('projectLoadFailed') })
          : projectsQuery.isPending
            ? t('projectLoading')
            : rows.length === 0
              ? t('projectEmpty')
              : rows.map(row => jsx(ProjectRow, {
                disabled: switching || (row.path && row.path === current),
                isCurrent: Boolean(row.path && row.path === current) || (!current && row.id === HOME_PROJECT_ID),
                label: row.label,
                path: row.path,
                onSelect: () => pick(row)
              }, row.id))
      })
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
    style: { position: 'relative', display: 'grid', justifyItems: 'center', width: 'auto', gap: 4, paddingBlock: 4 },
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
          jsx(Codicon, { name: open ? 'chevron-down' : 'chevron-up', size: 12 })
        ]
      }),
      open &&
        jsx('div', {
          id: listId,
          role: 'group',
          'aria-label': t('pickerTitle'),
          style: {
            position: 'absolute',
            zIndex: 10,
            left: 0,
            bottom: 'calc(100% - 1px)',
            width: 'min(18rem, 80vw)',
            maxHeight: 'min(12rem, 28vh)',
            overflowY: 'auto',
            padding: 4,
            border: '1px solid var(--ui-stroke-secondary)',
            borderRadius: 8,
            background: 'var(--ui-bg-elevated)',
            boxShadow: '0 8px 24px color-mix(in srgb, var(--ui-bg-base) 35%, transparent)'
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

function ChatPickerOverlay() {
  const { composer, sessionId } = useChatOverlay(0)
  const gatewayProfile = useValue(host.state.profile)
  const focusedProfile = useValue(host.state.focusedSessionProfile ?? host.state.profile)

  // chat.overlay exists for every visible chat. Only fresh drafts belong here;
  // a conversation with messages already has a runtime session and must not
  // show the profile/project controls. Hooks stay above this return so the
  // count does not change between a draft and an open session.
  if (sessionId || !composer) return null

  return jsx('div', {
    style: {
      position: 'absolute',
      top: Math.max(0, composer.top - 52),
      left: composer.left,
      width: composer.width,
      display: 'flex',
      justifyContent: 'flex-start',
      gap: 8,
      pointerEvents: 'auto',
      zIndex: 10
    },
    children: [
      jsx(ProfilePill, {}, 'profile'),
      jsx(ProjectPill, { profile: pickProfile(focusedProfile, gatewayProfile) }, 'project')
    ]
  })
}

function EmptyChatPicker({ sessionId }) {
  const gatewayProfile = useValue(host.state.profile)
  const focusedProfile = useValue(host.state.focusedSessionProfile ?? host.state.profile)

  return jsx('div', {
    style: {
      position: 'fixed',
      left: '1rem',
      bottom: 'calc(var(--composer-measured-height))',
      transform: 'translateY(8px)',
      display: 'flex',
      justifyContent: 'flex-start',
      gap: 8,
      pointerEvents: 'auto',
      zIndex: 10
    },
    children: [
      jsx(ProfilePill, {}),
      jsx(ProjectPill, { profile: pickProfile(focusedProfile, gatewayProfile) })
    ]
  })
}

function ExternalDraftRow() {
  const activeSessionId = useValue(host.state.activeSessionId)
  const focusedSessionId = useValue(host.state.focusedSessionId ?? host.state.activeSessionId)
  const focusedStoredSessionId = useValue(host.state.focusedStoredSessionId ?? host.state.activeSessionId)
  const gatewayProfile = useValue(host.state.profile)
  const focusedProfile = useValue(host.state.focusedSessionProfile ?? host.state.profile)

  if (!shouldShowDraftPill(activeSessionId, focusedSessionId, focusedStoredSessionId)) {
    return null
  }

  return jsx('div', {
    style: { paddingBlockStart: 8 },
    children: jsxs('div', {
      style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', gap: 8, width: '100%', paddingInlineStart: 16 },
      children: [
        jsx(ProfilePill, {}),
        jsx(ProjectPill, { profile: pickProfile(focusedProfile, gatewayProfile) })
      ]
    })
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
        switchFailed: args => `Could not switch to ${args}.`,
        emptyProject: 'Pick a project with a folder first.',
        projectLoadFailed: 'Could not load projects. Retry',
        projectEmpty: 'No projects available',
        projectLoading: 'Loading projects…',
        projectFailed: args => `Could not start a chat in ${args}.`,
        projectPickerTitle: 'Projects',
        projectAria: args => `Current project: ${args}. Click to switch.`,
        homeProject: 'Home'
      },
      zh: {
        emptyTarget: '请先选择一个 profile。',
        loadFailed: '加载失败，点击重试',
        empty: '没有可用的 profile',
        loading: '正在加载 profile…',
        pickerTitle: 'Profile 列表',
        pillAria: args => `当前 profile：${args}，点击切换`,
        switchFailed: args => `切换到 ${args} 失败。`,
        emptyProject: '请选择一个包含目录的项目。',
        projectLoadFailed: '项目加载失败，点击重试',
        projectEmpty: '没有可用的项目',
        projectLoading: '正在加载项目…',
        projectFailed: args => `无法在 ${args} 中开始对话。`,
        projectPickerTitle: 'Project 列表',
        projectAria: args => `当前项目：${args}，点击切换`,
        homeProject: '主目录'
      }
    })

    ctx.register({
      area: CHAT_EMPTY_AREA,
      id: 'empty-picker',
      data: { render: ({ sessionId }) => jsx(EmptyChatPicker, { sessionId }) }
    })

    ctx.register({
      area: CHAT_OVERLAY_AREA,
      id: 'chat-picker-overlay',
      render: ChatPickerOverlay
    })
  }
}
