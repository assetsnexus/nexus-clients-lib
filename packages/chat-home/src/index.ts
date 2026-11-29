export * from './contracts.js';
export * from './command.js';
export * from './permissions.js';
export * from './cache.js';
export * from './adapter.js';
export * from './assets.js';
export * from './registry.js';

export * from './widgets/notifications.js';
export * from './widgets/apps.js';
export * from './widgets/work.js';
export * from './widgets/recent-files.js';
export * from './widgets/action-inbox.js';

import type { HomeWidgetDefinition } from './contracts.js';
import { registerHomeWidgets } from './registry.js';
import { notificationsWidget } from './widgets/notifications.js';
import { appsWidget } from './widgets/apps.js';
import { workWidget } from './widgets/work.js';
import { recentFilesWidget } from './widgets/recent-files.js';
import { actionInboxWidget } from './widgets/action-inbox.js';

/**
 * Native Nexus widgets shipped with the SDK. A Nexus app registers additional
 * widgets through `registerHomeWidgets`; the host decides which are visible.
 */
export const NATIVE_HOME_WIDGETS: HomeWidgetDefinition[] = [
  notificationsWidget,
  appsWidget,
  workWidget,
  recentFilesWidget,
  actionInboxWidget,
];

/**
 * Idempotently register the native set. Hosts that want a fully custom home can
 * register their own widgets instead and never call this.
 */
export function registerNativeHomeWidgets(): void {
  registerHomeWidgets(NATIVE_HOME_WIDGETS);
}
