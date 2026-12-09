/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_DEV_ROLE_SWITCHER?: string;
  readonly VITE_DEV_MANAGER_EMAIL?: string;
  readonly VITE_DEV_MANAGER_PASSWORD?: string;
  readonly VITE_DEV_STAFF_EMAIL?: string;
  readonly VITE_DEV_STAFF_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}