export * from './contracts.js';
export * from './command.js';
export * from './permissions.js';
export * from './cache.js';
export * from './adapter.js';
export * from './assets.js';
export * from './identities.js';
export * from './registry.js';

export * from './widgets/notifications.js';
export * from './widgets/recent-messages.js';
export * from './widgets/apps.js';
export * from './widgets/work.js';
export * from './widgets/workspaces.js';
export * from './widgets/recent-files.js';
export * from './widgets/action-inbox.js';
export * from './file-open.js';
export * from './object-view.js';

/* Applet-named aliases — the public name for a home card. */
export {
  defineHomeWidget as defineHomeApplet,
  getHomeWidgets as getHomeApplets,
  registerHomeWidget as registerHomeApplet,
  registerHomeWidgets as registerHomeApplets,
  resetHomeWidgets as resetHomeApplets,
  resolveHomeLayout as resolveHomeAppletLayout,
} from './registry.js';
export {
  HOME_CACHE_TTL_MS,
  homeCacheKey as homeAppletCacheKey,
  loadHomeWidget as loadHomeApplet,
  readCachedHomeWidget as readCachedHomeApplet,
  runHomeWidget as runHomeApplet,
  writeCachedHomeWidget as writeCachedHomeApplet,
} from './cache.js';

import type { HomeWidgetDefinition } from './contracts.js';
import { registerHomeWidgets } from './registry.js';
import { notificationsWidget } from './widgets/notifications.js';
import { recentMessagesWidget } from './widgets/recent-messages.js';
import { appsWidget } from './widgets/apps.js';
import { workWidget } from './widgets/work.js';
import { workspacesWidget } from './widgets/workspaces.js';
import { recentFilesWidget } from './widgets/recent-files.js';
import { actionInboxWidget } from './widgets/action-inbox.js';

/**
 * Native Nexus widgets shipped with the SDK. A Nexus app registers additional
 * widgets through `registerHomeWidgets`; the host decides which are visible.
 */
export const NATIVE_HOME_WIDGETS: HomeWidgetDefinition[] = [
  notificationsWidget,
  recentMessagesWidget,
  appsWidget,
  workWidget,
  workspacesWidget,
  recentFilesWidget,
  actionInboxWidget,
];

/** Applet-named alias for the native set. */
export const NATIVE_HOME_APPLETS = NATIVE_HOME_WIDGETS;

/**
 * Idempotently register the native set. Hosts that want a fully custom home can
 * register their own widgets instead and never call this.
 */
export function registerNativeHomeWidgets(): void {
  registerHomeWidgets(NATIVE_HOME_WIDGETS);
}

/** Applet-named alias for registering the native set. */
export function registerNativeHomeApplets(): void {
  registerNativeHomeWidgets();
}
