// Tipos de vite-plugin-milpa (el plugin build-time). El fuente es JS plano
// auditable a propósito (lo que está en npm ES lo que corre); este .d.ts da el
// soporte TypeScript de primera. Subpath runtime: ver router.d.ts.
import type {Plugin} from 'vite';

export interface MilpaPwaOptions {
    /** Fuente del Service Worker, relativo a la app. Default: 'src/sw.js'. */
    swSrc?: string;
    /** Nombre del SW dentro del build. Default: 'sw.js'. */
    swDest?: string;
    /**
     * Ruta del shell del backend a precachear (cold-start offline + fallback),
     * p. ej. '/spa'. Bajo reverse proxy con sub-ruta, antepón el prefijo del
     * deploy (es build-time, igual que la base de los chunks).
     */
    shell?: string;
    /** Carpeta a globear para el precache. Default: el outDir del build. */
    globDirectory?: string;
}

export interface MilpaOptions {
    /** Entry de la app. Default: 'src/main.jsx'. */
    entry?: string;
    /**
     * Base pública EXPLÍCITA de los assets (toma control total). Default
     * derivada: `${ASSET_URL}/vite/<nombre-de-la-carpeta>/` — ASSET_URL es la
     * misma env var que lee el backend milpa en runtime (deploy bajo sub-ruta
     * de reverse proxy o CDN).
     */
    assetsUrl?: string | null;
    /**
     * Raíz public/ del PROYECTO backend (estilo Laravel), relativa a la app:
     * el build cae en `<publicDir>/<app>/`. Default: '../../public'.
     */
    publicDir?: string;
    /** Ruta del hot-file que decide dev/prod (modelo Laravel). Default: 'hot'. */
    hotFile?: string;
    /** PWA opcional con Serwist (injectManifest). Default: false. */
    pwa?: boolean | MilpaPwaOptions;
}

/**
 * TODO el pegamento backend-integration de milpa en una llamada (= el
 * laravel-vite-plugin de milpa): base + manifest + outDir, hot-file para HMR,
 * y PWA opcional. Cada opción se puede overridear; nada es mandatorio.
 */
export declare function milpa(options?: MilpaOptions): Plugin[];
