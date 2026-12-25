export type FactoryDashboardLink = { title: string; url?: string }

export type FactoryDashboardData = {
  status: string[]
  waiting: (FactoryDashboardLink & { url: string })[]
  now: {
    name: string
    state: 'working' | 'waiting' | 'idle'
    doing: string
    agents: { name: string; state: 'working' | 'waiting' | 'idle'; doing: string }[]
  }[]
  queue: FactoryDashboardLink[]
  done: { perDay: { day: string; count: string }[]; latest: { at: string; title: string }[] }
  cost: {
    total: string
    pieces: string
    windows: { window: string; dollars: string; pieces: string }[]
    chats: { name: string; dollars: string }[]
  }
  finish: { date: string; history: { when: string; said: string }[] }
}

export type FactoryDashboardNumbers = {
  data: FactoryDashboardData | null
  readAt: number | null
  error: string | null
}

export type FactoryDashboardLimit = { kind: string; percentUsed: number; resetsAt?: string }

declare module 'claude-code' {
  interface PluginState {
    'factory-dashboard': {
      numbers: Shaped<FactoryDashboardNumbers>
      limits: FactoryDashboardLimit[]
      open: Record<string, boolean>
    }
  }
}
