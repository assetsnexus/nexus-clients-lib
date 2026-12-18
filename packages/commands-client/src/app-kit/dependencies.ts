/**
 * Cross-app dependency rail:
 * `nexus.myapp.dependencies[<packageName>].actions.<capability>.<action>(payload)`.
 *
 * The consumer app declares a dependency by the provider's stable package name;
 * the provider declares its `appActions` (capability -> action -> endpoint). This
 * module turns the provider's declared actions into callable functions, so the
 * consumer never hardcodes a provider URL or action name.
 *
 * The `packageName` is the provider's stable identity. Seeding it the first time
 * is allowed; changing it later needs the provider owner/admin (the region
 * rejects a mismatch and logs a security warning). This module only consumes the
 * resolved name; it never mutates it.
 */

export interface AppActionEndpoint {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  optional?: boolean;
}

export interface AppActionP2p {
  enabled: boolean;
  publicUrl?: string;
}

export interface AppActions {
  [capability: string]:
    | {
        endpoints: Record<string, AppActionEndpoint>;
        p2p?: AppActionP2p;
      }
    | undefined;
}

export interface DependencyRef {
  /** The provider app's stable package name (owner-controlled). */
  packageName: string;
  /** The provider's declared actions. */
  appActions?: AppActions;
  /** The base URL (region proxy or P2P). */
  baseUrl: string;
}

export type DependencyAction = (payload?: unknown) => Promise<unknown>;

export interface DependencyActions {
  /** `dependencies[packageName].actions.<capability>.<action>(payload)`. */
  actions: Record<string, Record<string, DependencyAction>>;
}

export type DependencyCall = (input: {
  method: string;
  url: string;
  body?: unknown;
}) => Promise<unknown>;

/** Build the callable actions for one dependency. */
export function createDependencyActions(dep: DependencyRef, call: DependencyCall): DependencyActions {
  const actions: DependencyActions['actions'] = {};
  const base = dep.baseUrl.replace(/\/$/, '');
  for (const [capability, cap] of Object.entries(dep.appActions ?? {})) {
    if (!cap) continue;
    const group: Record<string, DependencyAction> = {};
    for (const [action, ep] of Object.entries(cap.endpoints)) {
      group[action] = (payload?: unknown) =>
        call({ method: ep.method, url: `${base}${ep.path}`, body: payload });
    }
    actions[capability] = group;
  }
  return { actions };
}

/** Build the `dependencies` map keyed by the provider's package name. */
export function createDependencies(
  deps: DependencyRef[],
  call: DependencyCall,
): Record<string, DependencyActions> {
  const out: Record<string, DependencyActions> = {};
  for (const dep of deps) out[dep.packageName] = createDependencyActions(dep, call);
  return out;
}
