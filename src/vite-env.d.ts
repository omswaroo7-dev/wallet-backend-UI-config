/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
  readonly VITE_WALLET_API_BASE_URL?: string;
  readonly VITE_WALLET_REALTIME_URL?: string;
  readonly VITE_WALLET_DEMO_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
