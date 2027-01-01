/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
declare const __APP_VERSION__: string;
/** Made by vite.config.ts from the files in public/. */
declare module 'virtual:art-manifest' {
  const files: [path: string, bytes: number, revision: string][];
  export default files;
}
