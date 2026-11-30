import { useEffect } from 'react';

/**
 * Login-with-Nexus state for a chat host.
 *
 * Chat data (conversations, contacts, home widgets) lives in Nexus, so a user
 * who signed in with an email one-time code but never linked Nexus sees empty
 * placeholders. Hosts pass this so the SDK can show a connect gate instead.
 */
export type NexusAuthGate = {
  /** Whether the current user has a valid Login with Nexus session. */
  linked: boolean;
  /**
   * Whether the host has an authenticated user at all (defaults to true). When
   * false the gate offers the login URL; otherwise it offers the settings URL.
   */
  authenticated?: boolean;
  /** Redirect for a user who is not signed in at all. */
  loginUrl?: string;
  /** Redirect for a signed-in user to connect/link Nexus (settings page). */
  settingsUrl?: string;
};

/**
 * Shown in place of the conversation list / home / thread when the user has no
 * valid Nexus login. The host injects the redirect URLs; without them the SDK
 * logs a warning and shows generic instructions.
 */
export function NexusConnectGate({ auth }: { auth?: NexusAuthGate }) {
  const authenticated = auth?.authenticated !== false;
  const url = authenticated ? auth?.settingsUrl : auth?.loginUrl;
  const title = authenticated ? 'Connect your Nexus account' : 'Sign in with Nexus';
  const body = authenticated
    ? 'Chat runs on your Nexus account. Connect Nexus in your settings to see conversations, agents and your home dashboard.'
    : 'Chat runs on your Nexus account. Sign in with Nexus to see conversations, agents and your home dashboard.';
  const action = authenticated ? 'Connect Nexus' : 'Sign in with Nexus';

  useEffect(() => {
    if (url) return;
    console.warn(
      `[nexus-chat] Nexus login is required but the host did not provide a ${
        authenticated ? 'settingsUrl' : 'loginUrl'
      }; showing generic connect instructions.`,
    );
  }, [url, authenticated]);

  return (
    <div className="nexus-chat__connect-gate" role="status">
      <div className="nexus-chat__connect-card">
        <h3>{title}</h3>
        <p>{body}</p>
        {url ? (
          <a className="nexus-chat__btn nexus-chat__btn--primary" href={url}>
            {action}
          </a>
        ) : (
          <p className="nexus-chat__connect-hint">
            Sign in with Nexus, or connect your Nexus account in your settings.
          </p>
        )}
      </div>
    </div>
  );
}
