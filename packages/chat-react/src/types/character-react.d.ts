declare module '@nexus/character-react' {
  import type { ComponentType, CSSProperties } from 'react';

  export type CompanionCanvasProps = {
    vrmUrl?: string;
    gestureManifestUrl?: string;
    mood?: string;
    clothes?: unknown;
    lipSyncEnabled?: boolean;
    /** 3D stage theme (dark/light). */
    theme?: 'dark' | 'light';
    className?: string;
    style?: CSSProperties;
    onHostReady?: (host: {
      speakWithLipSync: (stream: MediaStream, ctx?: AudioContext) => Promise<void>;
      stopLipSync: () => void;
      ensureLipSync?: (ctx?: AudioContext) => Promise<unknown>;
    } | null) => void;
    /** Catalog gate for `vrmUrl` — required for a non-platform VRM to be fetched. */
    validationStatus?: string | null;
    previewUnverified?: boolean;
  };

  export const CompanionCanvas: ComponentType<CompanionCanvasProps>;

  export function presenceToCompanionProps(p: {
    vrmUrl?: string | null;
    gestureManifestUrl?: string | null;
    defaultMood?: string | null;
    clothes?: unknown;
    settings?: { lip_sync_enabled?: boolean };
    vrmValidationStatus?: string | null;
  }): {
    vrmUrl?: string | null;
    gestureManifestUrl?: string | null;
    mood?: string;
    clothes?: unknown;
    lipSyncEnabled?: boolean;
    validationStatus?: string | null;
  };
}
