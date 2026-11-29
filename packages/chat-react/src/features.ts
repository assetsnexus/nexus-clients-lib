import { DEFAULT_FEATURES, type ChatFeatures } from '@nexus/chat-core';

/** React-only feature flags (not passed to chat-core createNexusChat). */
export type NexusChatReactFeatures = ChatFeatures & {
  /** Admin shell routes (Brain, Memory, …). Default off. */
  adminPanels?: boolean;
  /**
   * Native home dashboard when no conversation is selected. Default on: the
   * empty thread plus a dead composer is never useful. Set false to restore the
   * old `slots.empty` behaviour.
   */
  homeDashboard?: boolean;
};

export const DEFAULT_REACT_FEATURES: NexusChatReactFeatures = {
  ...DEFAULT_FEATURES,
  adminPanels: false,
  homeDashboard: true,
};

export function mergeReactFeatures(
  partial?: Partial<NexusChatReactFeatures>,
): NexusChatReactFeatures {
  return { ...DEFAULT_REACT_FEATURES, ...(partial || {}) };
}

/** Strip React-only keys before createNexusChat. */
export function coreFeaturesFromReact(
  features: NexusChatReactFeatures,
): ChatFeatures {
  const { adminPanels: _admin, homeDashboard: _home, ...core } = features;
  return core as ChatFeatures;
}
