
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PEERTRACK_API_URL: string;
  readonly VITE_PEERTRACK_BROWSER_WRITES_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
