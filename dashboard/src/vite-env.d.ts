/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LEDGER?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
