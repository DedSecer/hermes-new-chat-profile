/**
 * Plain-Node test suite for the profile-switcher desktop plugin.
 *
 *   node test_suite.mjs
 *
 * The plugin is a single ESM file whose only imports are `@hermes/plugin-sdk`,
 * `react` and `react/jsx-runtime`. Those three specifiers are rewritten to
 * inline data: URLs holding stubs, so the real plugin.js runs unmodified — no
 * bundler, no jsdom, no React runtime. Components are called directly and the
 * resulting element tree is walked as plain objects.
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'

const PLUGIN_URL = new URL('./plugin.js', import.meta.url)

// ── Stubbed globals the mock SDK reads ─────────────────────────────────────

const state = {
  bundles: {},
  composerSession: { sessionId: null, storedSessionId: null },
  hostCalls: { newChat: [], notify: [], notifyError: [] },
  locale: 'en',
  profiles: [],
  profileName: 'default'
}

globalThis.__state = state

const mockSdk = `
const s = globalThis.__state

export const host = {
  state: { activeSessionId: { get: () => s.composerSession?.sessionId }, profile: { get: () => s.profileName }, connectionId: { get: () => 'local' } },
  profiles: { list: async () => ({ profiles: s.profiles }) },
  newChat: async name => { s.hostCalls.newChat.push(name) },
  notify: notice => { s.hostCalls.notify.push(notice); return 'id' },
  notifyError: (error, fallback) => { s.hostCalls.notifyError.push({ error, fallback }) },
  request: async () => ({})
}

export const useValue = atom => (atom && typeof atom.get === 'function' ? atom.get() : atom)
export const usePluginI18n = () => (key, ...args) => {
  const bundle = s.bundles[s.locale] || s.bundles.en || {}
  const value = bundle[key]
  if (typeof value === 'function') return value(...args)
  return value === undefined ? key : value
}
export const useQuery = () => ({ data: { profiles: s.profiles }, error: null, isPending: false })
export const useComposerSession = () => s.composerSession
export const haptic = () => {}
export const cn = (...parts) => parts.filter(Boolean).join(' ')

export const COMPOSER_AREAS = { top: 'composer.top' }
export const AgentOrb = { __sdk: 'AgentOrb' }
export const Badge = { __sdk: 'Badge' }
export const Button = { __sdk: 'Button' }
export const Codicon = { __sdk: 'Codicon' }
export const Popover = { __sdk: 'Popover' }
export const PopoverContent = { __sdk: 'PopoverContent' }
export const PopoverTrigger = { __sdk: 'PopoverTrigger' }
export const Tip = { __sdk: 'Tip' }
export const profileColor = () => null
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

const reset = ({ composerSession = { sessionId: null, storedSessionId: null }, locale, profiles, profileName } = {}) => {
  state.hostCalls = { newChat: [], notify: [], notifyError: [] }
  state.composerSession = composerSession
  state.locale = locale ?? 'en'
  state.profileName = profileName ?? 'default'
  state.profiles = profiles ?? [
    { display_name: '', is_default: true, model: null, name: 'default', provider: null },
    { display_name: '', is_default: false, model: 'dex/claude-opus-5-5', name: 'ielts', provider: 'dex' },
    { display_name: 'Research Bot', is_default: false, model: null, name: 'research', provider: null }
  ]
}

// ── Contract ───────────────────────────────────────────────────────────────

const tests = []
const test = (name, fn) => tests.push({ fn, name })

test('default export declares the plugin id that matches its folder', () => {
  assert.equal(plugin.id, 'profile-switcher')
  assert.equal(typeof plugin.name, 'string')
  assert.ok(plugin.name.length > 0)
  assert.equal(typeof plugin.register, 'function')
})

test('register() ships en + zh bundles and keeps every interactive control outside the composer card', () => {
  reset()

  const registrations = []
  const ctx = {
    i18n: {
      register: (bundles, extra) => {
        state.bundles = bundles
        state.extraLayer = extra
      },
      t: key => key
    },
    register: contribution => {
      registrations.push(contribution)

      return () => {}
    }
  }

  plugin.register(ctx)

  assert.equal(registrations.length, 3)
  assert.equal(registrations.shift().area, 'chat.empty')
  assert.equal(registrations[0].area, 'composer.top')
  const marker = registrations[0].render()
  assert.equal(marker.type, 'style')
  assert.ok(marker.props.children.includes('[data-slot="composer-dock"]:has('))
  assert.equal(registrations[1].area, 'composer.underside')
  assert.equal(typeof registrations[0].render, 'function')
  assert.equal(typeof state.bundles.en.switchHint, 'string')
  assert.equal(typeof state.bundles.zh.switchHint, 'string')
  assert.equal(['pillTip', 'pickerTitle', 'pickerFooter', 'switching', 'emptyTarget', 'loadFailed', 'loading'].every(k => k in state.bundles.en), true)
  assert.equal(['pillTip', 'pickerTitle', 'pickerFooter', 'switching', 'emptyTarget', 'loadFailed', 'loading'].every(k => k in state.bundles.zh), true)
  assert.equal(typeof state.bundles.en.pillAria, 'function')
  assert.equal(typeof state.bundles.en.switchFailed, 'function')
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
  // The order never depends on which profile is current.
  assert.deepEqual(
    api.sortProfiles(list).map(row => row.name),
    api.sortProfiles([...list].reverse()).map(row => row.name)
  )
  assert.deepEqual(api.sortProfiles(null), [])
})

test('sidebar ranks win over names, missing entries and the selected profile', () => {
  const profiles = [{ name: 'alpha' }, { name: 'research' }, { name: 'default' }, { name: 'beta' }]
  for (const current of ['alpha', 'research']) {
    const rows = api.profileRows(profiles, current, ['research', 'deleted', 'research', 'default'])
    assert.deepEqual(rows.map(row => row.name), ['research', 'default', 'alpha', 'beta'])
  }
  assert.equal(api.profileRows(profiles, 'research', ['beta', 'research'])[0].name, 'beta')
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

test('shouldShowPill is true on a fresh draft and false in a live chat', () => {
  assert.equal(api.shouldShowPill({ sessionId: null }), true)
  assert.equal(api.shouldShowPill({ sessionId: '   ' }), true)
  assert.equal(api.shouldShowPill(undefined), true)
  assert.equal(api.shouldShowPill({ sessionId: 'sess-1' }), false)
})

test('switchToProfile opens a draft on that profile and refuses blank names', async () => {
  reset()

  const stubHost = { newChat: async name => state.hostCalls.newChat.push(name) }

  assert.equal(await api.switchToProfile(' research ', stubHost), true)
  assert.equal(await api.switchToProfile('   '), false)
  assert.equal(await api.switchToProfile(undefined), false)

  // Only the trimmed, real name reached newChat.
  assert.deepEqual(state.hostCalls.newChat, ['research'])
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
  const tree = contribution('composer.underside').render()
  assert.match(text(tree).join(' '), /Profile default/)
  assert.doesNotMatch(text(tree).join(' '), /research/)
})

test('bound sessions use the empty transcript slot only', () => {
  reset({ composerSession: { sessionId: 'bound' } })
  assert.equal(contribution('composer.underside').render(), null)
  assert.match(text(contribution('chat.empty').data.render({ sessionId: 'bound' })).join(' '), /Profile default/)
})

for (const [current, target] of [['default', 'research'], ['research', 'default']]) {
  test(`picker routes ${current} to ${target} using the canonical profile name`, async () => {
    reset({ profileName: current, locale: 'zh' })
    state.open = true
    const tree = contribution('composer.underside').render()
    const buttons = find(tree, node => node.type === 'button')
    assert.equal(buttons[0].props['aria-label'], `当前 profile：${current}，点击切换`)
    const rows = buttons.slice(1)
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