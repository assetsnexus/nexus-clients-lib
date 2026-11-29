import { Component, type ReactNode } from 'react';

type Props = { label?: string; children: ReactNode };
type State = { error: Error | null };

/**
 * Keeps one bad applet from taking down the dashboard (or the host shell).
 *
 * A widget loader already catches its own async failures; this catches a render
 * error (a malformed payload, a bad third-party applet) and shows a small local
 * retry card instead.
 */
export class AppletErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }): void {
    console.error('[nexus] applet render failed', this.props.label ?? '', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="nexus-chat-applet-error" role="alert">
        <strong>
          {this.props.label ? `${this.props.label} failed to load` : 'This applet failed to load'}
        </strong>
        <span>{this.state.error.message}</span>
        <button type="button" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}
