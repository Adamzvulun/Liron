// What comes from outside is text only, and the whole answer is refused when
// its shape is wrong: half a dashboard would read as a true one.
import type { FactoryDashboardData } from '../types'

type Check<T> = (value: unknown, path: string) => T

const bad = (path: string, want: string): never => {
  throw new Error(`${path}: expected ${want}`)
}

const text: Check<string> = (v, path) => {
  if (typeof v !== 'string' && typeof v !== 'number') return bad(path, 'text')
  // Control and direction-override characters could repaint a terminal.
  const clean = String(v).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
  return clean.length > 200 ? `${[...clean].slice(0, 199).join('')}…` : clean
}

const url: Check<string> = (v, path) =>
  typeof v === 'string' && v.length <= 2048 && /^https:\/\/[\x21-\x7e]+$/.test(v) ? v : bad(path, 'an https address')

const optional =
  <T>(check: Check<T>): Check<T | undefined> =>
  (v, path) =>
    v === undefined ? undefined : check(v, path)

const list =
  <T>(check: Check<T>): Check<T[]> =>
  (v, path) =>
    Array.isArray(v) && v.length <= 100 ? v.map((x, i) => check(x, `${path}[${i}]`)) : bad(path, 'a list of at most 100')

const object =
  <T>(fields: { [K in keyof T]-?: Check<T[K]> }): Check<T> =>
  (v, path) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad(path, 'an object')
    const out: Record<string, unknown> = {}
    for (const [key, check] of Object.entries(fields) as [string, Check<unknown>][]) {
      const got = check((v as Record<string, unknown>)[key], `${path}.${key}`)
      if (got !== undefined) out[key] = got
    }
    return out as T
  }

const state: Check<'working' | 'waiting' | 'idle'> = (v, path) =>
  v === 'working' || v === 'waiting' || v === 'idle' ? v : bad(path, 'working, waiting or idle')

const agent = { name: text, state, doing: text }

const shape = object<FactoryDashboardData>({
  status: list(text),
  waiting: list(object({ title: text, url })),
  now: list(object({ ...agent, agents: list(object(agent)) })),
  queue: list(object({ title: text, url: optional(url) })),
  done: object({
    perDay: list(object({ day: text, count: text })),
    latest: list(object({ at: text, title: text })),
  }),
  cost: object({
    total: text,
    pieces: text,
    windows: list(object({ window: text, dollars: text, pieces: text })),
    chats: list(object({ name: text, dollars: text })),
  }),
  finish: object({ date: text, history: list(object({ when: text, said: text })) }),
})

export const parseNumbers = (stdout: string): FactoryDashboardData => {
  let json: unknown
  try {
    json = JSON.parse(stdout)
  } catch {
    throw new Error('the answer is not JSON')
  }
  return shape(json, 'data')
}
