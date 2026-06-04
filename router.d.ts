// Tipos de vite-plugin-milpa/router (el subpath RUNTIME: file-based routing
// para react-router 7 en modo library). El fuente es JS plano auditable; los
// globs los llama el CONSUMIDOR (import.meta.glob es compile-time y resuelve
// relativo al archivo que lo contiene — no puede vivir en node_modules).
import type {RouteObject} from 'react-router';

/**
 * El mapa que devuelve import.meta.glob SIN eager: archivo → loader perezoso.
 * Cada loader se vuelve un chunk propio (code-splitting por ruta).
 */
export type GlobMap = Record<string, () => Promise<unknown>>;

export interface BuildRoutesGlobs {
    /**
     * Glob de las páginas "core" del shell (carpeta pages/, recursivo).
     * Convención: index → raíz de su carpeta, [id] → :id, prefijo _ → no-ruta.
     */
    pages?: GlobMap;
    /**
     * Glob de las páginas por módulo (modules/<m>/pages/, recursivo): cada
     * módulo se monta bajo /<m>; su _layout (opcional) envuelve sus rutas.
     * Espejo de los Modules/<X>/Http del backend milpa.
     */
    modules?: GlobMap;
}

/**
 * Construye el árbol RouteObject[] de react-router desde tus globs. Llamar sin
 * ninguno truena con instrucción (nunca falla en silencio).
 */
export declare function buildRoutes(globs?: BuildRoutesGlobs): RouteObject[];
