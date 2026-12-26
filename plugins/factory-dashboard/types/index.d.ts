export type FactoryDashboardLimits = {
  windows: { kind: string; percentUsed: number; resetsAt?: string }[];
  // When the figures were measured; null when a poll found them.
  readAt: number | null;
};

declare module 'claude-code' {
  interface PluginState {
    'factory-dashboard': {
      limits: FactoryDashboardLimits;
      tick: number;
    };
  }
}
