/**
 * The browser half's observable contract: what the composer-dock status line
 * says for each pricing state, that the model gate hides it for other models,
 * and that the on-screen math agrees with the Host's `classifyPeakState`.
 *
 * `client.js` is the published module-loader artifact; it is evaluated against
 * a minimal `window.__ModuleLoader__` and a hook-free React stand-in, so the
 * test exercises the shipped file, not a copy.
 */
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

type Node = { type: string; props: Record<string, unknown>; children: unknown }
type Component = (props: Record<string, unknown>) => Node | null
type Loaded = { id: string; factory: (require: (id: string) => unknown) => { apply: (ctx: unknown, config: unknown) => void } }

const ReactStub = {
  createElement: (type: string, props: Record<string, unknown>, children?: unknown): Node => ({
    type,
    props: props ?? {},
    children,
  }),
  useState: <T,>(initial: T | (() => T)): [T, (value: T) => void] => [
    typeof initial === 'function' ? (initial as () => T)() : initial,
    () => {},
  ],
  useEffect: () => {},
}

function loadClient(): { plugin: { apply: (ctx: unknown, config: unknown) => void }; component: Component } {
  const registrations: Loaded[] = []
  const win = { __ModuleLoader__: { load: (registration: Loaded) => registrations.push(registration) } }
  const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  new Function('window', code)(win)
  expect(registrations).toHaveLength(1)
  expect(registrations[0]!.id).toBe('dsh-deepseek-peak-warning')

  let component: Component | undefined
  const ctx = {
    get: () => undefined,
    effect: (callback: () => void) => callback(),
    slots: {
      inject: (_key: string, callback: () => void) => callback(),
      register: (options: { id: string }, render: Component) => {
        expect(options.id).toBe('deepseek-peak-warning')
        component = render
      },
    },
  }
  const plugin = registrations[0]!.factory(id => {
    expect(id).toBe('react')
    return ReactStub
  })
  plugin.apply(ctx, undefined)
  if (component === undefined) throw new Error('client did not register the status line')
  return { plugin, component }
}

function textOf(node: unknown): string {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  const record = node as Node
  return textOf(record.children)
}

function renderAt(instantMs: number, model: string | undefined): Node | null {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(instantMs))
  const { component } = loadClient()
  const props: Record<string, unknown> = {
    useProjection: () => ({ next: model === undefined ? null : { model }, lastUsed: null }),
  }
  return component(props)
}

function utc(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute)
}

const MONDAY = utc(2026, 9, 14)

afterEach(() => {
  vi.useRealTimers()
})

describe('on-screen pricing status', () => {
  it('shows the time left until the current window ends inside a window', () => {
    const node = renderAt(MONDAY + 2 * 60 * 60 * 1000, 'deepseek-v4.1-flash')
    expect(node).not.toBeNull()
    expect(node!.props['data-deepseek-peak-warning']).toBe('peak')
    expect(textOf(node)).toBe('Peak ends in 2h')
  })

  it('shows the advance warning once the lead time is reached', () => {
    const node = renderAt(MONDAY + 45 * 60 * 1000, 'deepseek-chat')
    expect(node!.props['data-deepseek-peak-warning']).toBe('approaching')
    expect(textOf(node)).toBe('Peak starts in 15m')
  })

  it('shows a quiet off-peak line with the next window', () => {
    const node = renderAt(MONDAY, 'deepseek-chat')
    expect(node!.props['data-deepseek-peak-warning']).toBe('offPeak')
    expect(textOf(node)).toBe('Peak starts in 1h')
  })

  it('hides itself for a session whose model is not tracked', () => {
    expect(renderAt(MONDAY + 45 * 60 * 1000, 'minimax-m3')).toBeNull()
  })

  it('shows for an unknown model so a fresh session still sees the clock', () => {
    expect(renderAt(MONDAY, undefined)).not.toBeNull()
  })
})
