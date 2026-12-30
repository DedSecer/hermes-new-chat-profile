/**
 * Plain-Node test suite for the new-chat-profile desktop plugin.
 *
 *   node test_suite.mjs
 *
 * The plugin is a single ESM file whose only imports are `@hermes/plugin-sdk`,
 * `react` and `react/jsx-runtime`. Those three specifiers are rewritten to
 * inline data: URLs holding stubs, so desktop/plugin.js runs unmodified — no
 * bundler, no jsdom, no React runtime. Components are called directly and the
 * resulting element tree is walked as plain objects.
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'

const PLUGIN_URL = new URL('./desktop/plugin.js', import.meta.url)

// ── Stubbed globals the mock SDK reads ─────────────────────────────────────

const state = {
  activeSessionId: null,
  bundles: {},
  focusedProfile: null,
  focusedSessionId: null,
  focusedStoredSessionId: null,
  hostCalls: { newChat: [], notify: [], notifyError: [], request: [], openSession: [] },
  locale: 'en',
  cwd: '',
  open: false,
  profiles: [],
  projects: [],
  profileName: 'default'
}

globalThis.__state = state

const mockSdk = `
const s = globalThis.__state

export const host = {
  state: {
    activeSessionId: { get: () => s.activeSessionId },
    focusedSessionId: { get: () => s.focusedSessionId },
    focusedStoredSessionId: { get: () => s.focusedStoredSessionId },
    focusedSessionProfile: { get: () => s.focusedProfile },
    profile: { get: () => s.profileName },
    cwd: { get: () => s.cwd },
    connectionId: { get: () => 'local' }
  },
  profiles: { list: async () => ({ profiles: s.profiles }) },
  request: async (method, params) => {
    s.hostCalls.request.push({ method, params })
    if (method === 'projects.tree') return { projects: s.projects }
    if (method === 'session.create') return { stored_session_id: 'session-project' }
    return {}
  },
  openSession: async (id, options) => { s.hostCalls.openSession.push({ id, options }) },
  newChat: async name => { s.hostCalls.newChat.push(name) },
  notify: notice => { s.hostCalls.notify.push(notice); return 'id' },
  notifyError: (error, fallback) => { s.hostCalls.notifyError.push({ error, fallback }) },
  request: async () => ({})
}

export const useValue = atom => (atom && typeof atom.get === 'function' ? atom.get() : atom)
export const useChatOverlay = () => ({
  composer: { top: 100, left: 50, width: 400 },
  landing: !globalThis.__state.activeSessionId,
  sessionId: globalThis.__state.activeSessionId
})
export const usePluginI18n = () => (key, ...args) => {
  const bundle = s.bundles[s.locale] || s.bundles.en || {}
  const value = bundle[key]
  if (typeof value === 'function') return value(...args)
  return value === undefined ? key : value
}
export const useQuery = () => ({ data: { profiles: s.profiles }, error: null, isPending: false })
export const haptic = () => {}
export const cn = (...parts) => parts.filter(Boolean).join(' ')

export const CHAT_EMPTY_AREA = 'chat.empty'
export const CHAT_OVERLAY_AREA = 'chat.overlay'
export const COMPOSER_AREAS = { top: 'composer.top', underside: 'composer.underside' }
export const AgentOrb = { __sdk: 'AgentOrb' }
export const Codicon = { __sdk: 'Codicon' }
`

const mockReact = `
export const state = globalThis.__state
export const useId = () => 'profile-list'
export const useState = initial => [typeof initial === 'boolean' ? state.open : typeof initial === 'function' ? initial() : initial, () => {}]
export const useMemo = (fn) => fn()
export const useCallback = fn => fn
export const useEffect = () => {}
export const useRef = value => ({ current: value })
`

const mockJsxRuntime = `
const normaliseChildren = props => {
  if (!props || props.children === undefined) return props || {}
  return props
}
export function jsx(type, props, key) {
  return { type, key, props: normaliseChildren(props) }
}
export const jsxs = jsx
export const Fragment = 'Fragment'
`

let code = fs.readFileSync(PLUGIN_URL, 'utf8')

code = code.replaceAll("from '@hermes/plugin-sdk'", `from "data:text/javascript,${encodeURIComponent(mockSdk)}"`)
code = code.replaceAll("from 'react'", `from "data:text/javascript,${encodeURIComponent(mockReact)}"`)
code = code.replaceAll("from 'react/jsx-runtime'", `from "data:text/javascript,${encodeURIComponent(mockJsxRuntime)}"`)

const api = await import(`data:text/javascript,${encodeURIComponent(code)}`)
const plugin = api.default

// ── Element-tree helpers ───────────────────────────────────────────────────

/** Flatten an element tree into its rendered text, calling our components. */
function text(node, out = []) {
  if (node === null || node === undefined || node === false || node === true) {
    return out
  }

  if (Array.isArray(node)) {
    for (const child of node) {
      text(child, out)
    }

    return out
  }

  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))

    return out
  }

  if (typeof node !== 'object') {
    return out
  }

  const { type, props } = node

  if (typeof type === 'function') {
    return text(type(props), out)
  }

  return text(props && props.children, out)
}

/** Every element node (components already called) matching `predicate`. */
function find(node, predicate, out = []) {
  if (node === null || node === undefined || node === false || node === true) {
    return out
  }

  if (Array.isArray(node)) {
    for (const child of node) {
      find(child, predicate, out)
    }

    return out
  }

  if (typeof node !== 'object' || typeof node === 'string' || typeof node === 'number') {
    return out
  }

  const rendered = typeof node.type === 'function' ? node.type(node.props) : node

  if (typeof rendered === 'object' && rendered && rendered.props) {
    if (predicate(rendered)) {
      out.push(rendered)
    }

    find(rendered.props.children, predicate, out)
  }

  return out
}

const reset = ({ activeSessionId = null, cwd = '', focusedProfile = null, focusedSessionId = null, focusedStoredSessionId = null, locale, profiles, projects, profileName } = {}) => {
  state.hostCalls = { newChat: [], notify: [], notifyError: [], request: [], openSession: [] }
  state.activeSessionId = activeSessionId
  state.cwd = cwd
  state.focusedProfile = focusedProfile
  state.focusedSessionId = focusedSessionId
  state.focusedStoredSessionId = focusedStoredSessionId
  state.locale = locale ?? 'en'
  state.profileName = profileName ?? 'default'
  state.profiles = profiles ?? [
    { display_name: '', is_default: true, model: null, name: 'default', provider: null },
    { display_name: '', is_default: false, model: 'dex/claude-opus-5-5', name: 'ielts', provider: 'dex' },
    { display_name: 'Research Bot', is_default: false, model: null, name: 'research', provider: null }
  ]
  state.projects = projects ?? [
    { id: 'p-hermes', name: 'Hermes', primary_path: '/Users/dedsecer/Repo/hermes' },
    { id: 'p-switcher', name: 'Profile Switcher', primary_path: '/Users/dedsecer/Repo/hermes-profile-switcher' }
  ]
}

// ── Contract ───────────────────────────────────────────────────────────────

const tests = []
const test = (name, fn) => tests.push({ fn, name })

test('default export declares the plugin id that matches its manifest', () => {
  assert.equal(plugin.id, 'new-chat-profile')
  assert.equal(typeof plugin.name, 'string')
  assert.ok(plugin.name.length > 0)
  assert.equal(typeof plugin.register, 'function')
})

test('register() ships en + zh bundles and uses the chat overlay slot', () => {
  reset()

  const registrations = []
  const ctx = {
    i18n: {
      register: bundles => {
        state.bundles = bundles
      },
      t: key => key
    },
    register: contribution => {
      registrations.push(contribution)

      return () => {}
    }
  }

  plugin.register(ctx)

  assert.equal(registrations.length, 2)
  assert.equal(registrations[0].area, 'chat.empty')
  assert.equal(typeof registrations[0].data.render, 'function')
  assert.equal(registrations[1].area, 'chat.overlay')
  assert.equal(typeof registrations[1].render, 'function')

  const requiredKeys = ['emptyTarget', 'loadFailed', 'empty', 'loading', 'pickerTitle']
  assert.equal(requiredKeys.every(k => typeof state.bundles.en[k] === 'string'), true)
  assert.equal(requiredKeys.every(k => typeof state.bundles.zh[k] === 'string'), true)
  assert.equal(typeof state.bundles.en.pillAria, 'function')
  assert.equal(typeof state.bundles.en.switchFailed, 'function')
  assert.equal(typeof state.bundles.zh.pillAria, 'function')
  assert.equal(typeof state.bundles.zh.switchFailed, 'function')
})

// ── Pure helpers ───────────────────────────────────────────────────────────

test('resolveCurrentProfile normalises blanks to the root profile', () => {
  assert.equal(api.resolveCurrentProfile(undefined), 'default')
  assert.equal(api.resolveCurrentProfile(null), 'default')
  assert.equal(api.resolveCurrentProfile(''), 'default')
  assert.equal(api.resolveCurrentProfile('   '), 'default')
  assert.equal(api.resolveCurrentProfile('  ielts '), 'ielts')
  assert.equal(api.resolveCurrentProfile(42), 'default')
})

test('normalizeProfiles drops unusable rows and de-duplicates', () => {
  assert.deepEqual(api.normalizeProfiles(undefined), [])
  assert.deepEqual(api.normalizeProfiles('nope'), [])
  assert.deepEqual(api.normalizeProfiles([null, 7, {}, { name: '  ' }, { name: 5 }]), [])

  const rows = api.normalizeProfiles([{ name: ' a ' }, { name: 'a' }, { name: 'b', model: 'm' }])

  assert.deepEqual(
    rows.map(row => row.name),
    ['a', 'b']
  )
  assert.equal(rows[0].name, 'a')
})

test('profileLabel prefers display_name, then the canonical name, and reads default as Hermes', () => {
  assert.equal(api.profileLabel({ display_name: '  ', name: 'ielts' }), 'ielts')
  assert.equal(api.profileLabel({ display_name: ' Research Bot ', name: 'research' }), 'Research Bot')
  assert.equal(api.profileLabel({ name: 'default' }), 'Hermes')
  assert.equal(api.profileLabel({ name: 'DEFAULT' }), 'DEFAULT')
  assert.equal(api.profileLabel({}), 'default')
  assert.equal(api.profileLabel(null), 'default')
})

test('profileSubtitle is the pinned model, else empty', () => {
  assert.equal(api.profileSubtitle({ model: ' dex/claude-opus-5-5 ' }), 'dex/claude-opus-5-5')
  assert.equal(api.profileSubtitle({ model: null }), '')
  assert.equal(api.profileSubtitle({}), '')
  assert.equal(api.profileSubtitle(null), '')
})

test('sortProfiles is alphabetical by label and stable when switching profile', () => {
  const list = [{ name: 'zeta' }, { name: 'default' }, { name: 'Alpha' }, { name: 'beta' }]

  const labels = api.sortProfiles(list).map(api.profileLabel)

  assert.deepEqual(labels, ['Alpha', 'beta', 'Hermes', 'zeta'])
  assert.deepEqual(
    api.sortProfiles(list).map(row => row.name),
    api.sortProfiles([...list].reverse()).map(row => row.name)
  )
  assert.deepEqual(api.sortProfiles(null), [])
})

test('profileRows flags the live profile exactly once and keeps every row', () => {
  const rows = api.profileRows(
    [{ name: 'research' }, { name: 'default' }, { name: 'ielts', model: 'm' }],
    ' ielts '
  )

  assert.deepEqual(
    rows.map(row => row.name),
    ['default', 'ielts', 'research']
  )
  assert.deepEqual(
    rows.filter(row => row.isCurrent).map(row => row.name),
    ['ielts']
  )
  assert.equal(rows[1].subtitle, 'm')
  assert.deepEqual(api.profileRows(null, 'nobody').filter(row => row.isCurrent), [])
})

test('shouldShowDraftPill is true on a fresh draft and false when any session is active or focused', () => {
  assert.equal(api.shouldShowDraftPill(null, null, null), true)
  assert.equal(api.shouldShowDraftPill('   ', undefined, ''), true)
  assert.equal(api.shouldShowDraftPill('sess-1', null, null), false)
  assert.equal(api.shouldShowDraftPill(null, 'sess-2', null), false)
  assert.equal(api.shouldShowDraftPill(null, null, 'stored-3'), false)
})

test('pickProfile prefers focusedSessionProfile over gateway profile', () => {
  assert.equal(api.pickProfile('ielts', 'default'), 'ielts')
  assert.equal(api.pickProfile('  ', 'research'), 'research')
  assert.equal(api.pickProfile(null, ''), 'default')
})

test('switchToProfile opens a draft on that profile and refuses blank names', async () => {
  reset()

  const stubHost = { newChat: async name => state.hostCalls.newChat.push(name) }

  assert.equal(await api.switchToProfile(' research ', stubHost), true)
  assert.equal(await api.switchToProfile('   '), false)
  assert.equal(await api.switchToProfile(undefined), false)

  assert.deepEqual(state.hostCalls.newChat, ['research'])
})

test('normalizeProjects drops malformed and duplicate rows and sorts labels', () => {
  assert.deepEqual(
    api.sortProjects({ projects: [
      { id: 'z', name: 'Zeta', primary_path: '/z' },
      { id: 'a', label: 'Alpha', path: '/a' },
      { id: 'z', name: 'Duplicate', primary_path: '/other' },
      { id: '', name: 'Invalid' },
      null
    ] }),
    [
      { id: 'a', label: 'Alpha', path: '/a' },
      { id: 'z', label: 'Zeta', path: '/z' }
    ]
  )
  assert.equal(api.projectCwd({ id: '__home__' }), '')
  assert.equal(api.projectCwd({ id: 'p', path: ' /tmp/project ' }), '/tmp/project')
})

test('project scope keeps the focused profile and never substitutes default', () => {
  assert.equal(api.projectProfile('ielts', 'research'), 'ielts')
  assert.equal(api.projectProfile('  ', 'research'), 'research')
  assert.equal(api.projectProfile('', ''), '')
  assert.equal(api.captureProjectScope('local', ''), null)
  assert.deepEqual(api.captureProjectScope(' local ', ' ielts '), { connectionId: 'local', profile: 'ielts' })
  assert.equal(
    api.matchProfileRoute(
      [
        { connectionId: 'local', profile: 'default', targetProfile: 'default' },
        { connectionId: 'other', profile: 'ielts', targetProfile: 'ielts' }
      ],
      { connectionId: 'local', profile: 'ielts' }
    ),
    null
  )
})

test('loadProjectTree uses only the captured route when another profile is default', async () => {
  const calls = []
  const ielts = { connectionId: 'local', profile: 'ielts', targetProfile: 'ielts' }
  const stubHost = {
    profileRoutes: async connectionId => {
      calls.push({ connectionId })
      return [
        { connectionId: 'local', profile: 'default', targetProfile: 'default' },
        ielts
      ]
    },
    requestProfile: async (route, method, params) => {
      calls.push({ route, method, params })
      return { projects: [] }
    }
  }

  const loaded = await api.loadProjectTree({ connectionId: 'local', profile: 'ielts' }, stubHost)
  assert.equal(loaded.route, ielts)
  assert.deepEqual(calls, [
    { connectionId: 'local' },
    { route: ielts, method: 'projects.tree', params: { preview_limit: 1 } }
  ])
  await assert.rejects(
    () => api.loadProjectTree({ connectionId: 'local', profile: 'research' }, stubHost),
    /No route available for profile "research"/
  )
})

test('startProjectChat creates and opens a session on the captured profile route', async () => {
  const calls = []
  const route = { connectionId: 'local', profile: 'research', targetProfile: 'research' }
  const stubHost = {
    requestProfile: async (usedRoute, method, params) => {
      calls.push({ route: usedRoute, method, params })
      return { stored_session_id: 'session-1' }
    },
    openSession: async (id, options) => calls.push({ id, options })
  }

  assert.equal(
    await api.startProjectChat({ id: 'p', path: '/tmp/project' }, { profile: 'research', route }, stubHost),
    true
  )
  assert.equal(await api.startProjectChat({ id: 'p', path: '/tmp/project' }, { profile: '', route }, stubHost), false)
  assert.deepEqual(calls, [
    { route, method: 'session.create', params: { cwd: '/tmp/project', cwd_explicit: true } },
    { id: 'session-1', options: { profile: 'research', intent: 'in-place', keepAllProfilesScope: false } }
  ])
})

test('startProjectChat retries without cwd_explicit on the same captured route', async () => {
  const calls = []
  const route = { connectionId: 'local', profile: 'ielts', targetProfile: 'ielts' }
  const stubHost = {
    requestProfile: async (usedRoute, method, params) => {
      calls.push({ route: usedRoute, method, params })
      if (params.cwd_explicit) throw new Error('invalid params for session.create: cwd_explicit: unknown field')
      return { stored_session_id: 'session-2' }
    },
    openSession: async () => {}
  }

  assert.equal(await api.startProjectChat({ id: 'p', path: '/tmp/project' }, { profile: 'ielts', route }, stubHost), true)
  assert.deepEqual(calls, [
    { route, method: 'session.create', params: { cwd: '/tmp/project', cwd_explicit: true } },
    { route, method: 'session.create', params: { cwd: '/tmp/project' } }
  ])
})

test('switchToProfile propagates a backend failure', async () => {
  reset()

  const failing = {
    newChat: async () => {
      throw new Error('profile "ghost" is not installed')
    }
  }

  await assert.rejects(() => api.switchToProfile('ghost', failing), /not installed/)
})

function contribution(area) {
  const entries = []
  plugin.register({ i18n: { register: bundles => { state.bundles = bundles } }, register: entry => entries.push(entry) })
  return entries.find(entry => entry.area === area)
}

test('a closed draft picker identifies the profile by its canonical name', () => {
  reset()
  state.open = false
  const tree = contribution('chat.empty').data.render({ sessionId: 'empty-1' })
  assert.match(text(tree).join(' '), /Profile default/)
  assert.doesNotMatch(text(tree).join(' '), /research/)
})

test('overlay shows on a fresh draft and hides once that draft becomes a session', () => {
  reset({ activeSessionId: null, focusedSessionId: null })
  assert.ok(contribution('chat.overlay').render())
  reset({ activeSessionId: 'sess-9', focusedProfile: 'ielts', profileName: 'research' })
  assert.equal(contribution('chat.overlay').render(), null)
})

for (const [current, target] of [['default', 'research'], ['research', 'default']]) {
  test(`picker routes ${current} to ${target} using the canonical profile name`, async () => {
    reset({ profileName: current, locale: 'zh' })
    state.open = true
    const tree = contribution('chat.overlay').render()
    const buttons = find(tree, node => node.type === 'button')
    assert.equal(buttons[0].props['aria-label'], `当前 profile：${current}，点击切换`)
    const rows = buttons.slice(1, 1 + state.profiles.length)
    assert.equal(rows.length, state.profiles.length)
    const row = name => rows.find(button => text(button).includes(name))
    assert.equal(row(current).props.disabled, true)
    await row(target).props.onClick()
    assert.deepEqual(state.hostCalls.newChat, [target])
  })
}

// ── Runner ─────────────────────────────────────────────────────────────────

let failed = 0

for (const { fn, name } of tests) {
  try {
    await fn()
    console.log(`  ok   ${name}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${name}`)
    console.log(`       ${error && error.message}`)
  }
}

console.log(`\n${tests.length - failed}/${tests.length} passed`)

if (failed) {
  process.exitCode = 1
}
