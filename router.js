// vite-plugin-milpa/router — file-based routing para react-router 7 en modo
// LIBRARY (createBrowserRouter), pensado para SPAs servidas por un backend
// (milpa, Laravel, Django). Es el subpath RUNTIME del paquete: el plugin
// (index.js) corre en Node al buildear; esto se bundlea DENTRO de tu app
// (mismo patrón que @serwist/vite + @serwist/vite/worker).
//
// Convención (ESPEJO del backend milpa, que auto-monta Modules/<X>/Http):
//
//   pages/**/*               → rutas "core" del shell      /acerca
//   modules/<m>/pages/**/*   → rutas del módulo <m>        /<m>/...
//
//   index.*     → la raíz de su carpeta ('' como segmento)
//   [id].*      → segmento dinámico  :id  (useParams() en la página)
//   _layout.*   → layout del módulo (envuelve sus rutas; opcional)
//   _otro.*     → ignorado (prefijo '_' = no-ruta, como un parcial)
//
// 10 devs = 10 carpetas en modules/: cada quien dropea páginas en SU módulo y
// la ruta existe — nadie toca un router central ni pisa al vecino.
//
// POR QUÉ recibe los globs en vez de llamarlos (la decisión clave del paquete):
// import.meta.glob es compile-time de Vite y resuelve RELATIVO al archivo que lo
// contiene — si viviera aquí (node_modules) globearía este paquete, no tus pages
// (y Vite ni transforma globs cuyo importer está en node_modules; issue #2390).
// El glob va en TU código; aquí solo se interpreta el mapa {archivo: loader}:
//
//     import {buildRoutes} from 'vite-plugin-milpa/router';
//     const routes = buildRoutes({
//         pages:   import.meta.glob('./pages/**/*.jsx'),
//         modules: import.meta.glob('./modules/*/pages/**/*.jsx'),
//     });
//
// Globs SIN eager devuelven () => import(...): cada página es un chunk propio
// (code-splitting por ruta GRATIS, como el App Router de Next). Bonus: como el
// glob es tuyo, este módulo NO depende de Vite — sirve cualquier bundler que
// produzca el mismo mapa. JS plano sin JSX a propósito: createElement es el
// equivalente compilado de <X/> y los bundlers NO parsean JSX en .js de
// node_modules (esbuild: JSX solo en .jsx/.tsx; vite issue #8954).

import {createElement, lazy} from 'react';

// 'productos/[id].jsx' → 'productos/:id' · 'index.jsx' → '' · acepta .jsx/.tsx/.js/.ts
function toPath(relativeFile) {
    return relativeFile
        .replace(/\.(jsx|tsx|js|ts)$/, '')
        .split('/')
        .map((segment) => (segment === 'index' ? '' : segment.replace(/^\[(.+)\]$/, ':$1')))
        .filter(Boolean)
        .join('/');
}

function lazyElement(loader) {
    return createElement(lazy(loader));
}

function toRoute(path, loader) {
    return path === '' ? {index: true, element: lazyElement(loader)} : {path, element: lazyElement(loader)};
}

// Basename con prefijo '_' = no-ruta (el _layout de módulo se trata aparte).
function isHidden(relativeFile) {
    return relativeFile.split('/').pop().startsWith('_');
}

const PAGES_RE = /\/pages\/(.+)$/;
const MODULE_RE = /\/modules\/([^/]+)\/pages\/(.+)$/;
const LAYOUT_RE = /^_layout\.(jsx|tsx|js|ts)$/;

/**
 * Construye el árbol de rutas (RouteObject[] de react-router) desde los mapas
 * de import.meta.glob del CONSUMIDOR. Ambas claves son opcionales, pero llamar
 * sin ninguna truena con instrucción (tenet milpa: nunca fallar en silencio).
 */
export function buildRoutes({pages, modules} = {}) {
    if (pages === undefined && modules === undefined) {
        throw new Error(
            'buildRoutes necesita tus globs — en TU código (import.meta.glob resuelve relativo ' +
                "al archivo que lo contiene): buildRoutes({pages: import.meta.glob('./pages/**/*.jsx'), " +
                "modules: import.meta.glob('./modules/*/pages/**/*.jsx')}).",
        );
    }
    const routes = [];

    // Páginas core del shell (las del equipo "plataforma").
    for (const [file, loader] of Object.entries(pages ?? {})) {
        const match = file.match(PAGES_RE);
        if (!match) {
            throw new Error(`'${file}' no sigue la convención pages/ — ¿el glob de \`pages\` apunta a otra carpeta?`);
        }
        if (isHidden(match[1])) continue;
        routes.push(toRoute(toPath(match[1]), loader));
    }

    // Páginas por módulo, agrupadas y montadas bajo /<modulo>.
    const byModule = new Map();
    const layouts = new Map();
    for (const [file, loader] of Object.entries(modules ?? {})) {
        const match = file.match(MODULE_RE);
        if (!match) {
            throw new Error(
                `'${file}' no sigue la convención modules/<m>/pages/ — ¿el glob de \`modules\` apunta a otra carpeta?`,
            );
        }
        const [, moduleName, relativeFile] = match;
        if (LAYOUT_RE.test(relativeFile)) {
            layouts.set(moduleName, loader); // no es página: es el wrapper del módulo
            continue;
        }
        if (isHidden(relativeFile)) continue;
        if (!byModule.has(moduleName)) byModule.set(moduleName, []);
        byModule.get(moduleName).push(toRoute(toPath(relativeFile), loader));
    }
    for (const [moduleName, children] of byModule) {
        const layoutLoader = layouts.get(moduleName);
        routes.push({
            path: moduleName,
            // Sin _layout, react-router renderiza los hijos directo (<Outlet/> implícito).
            ...(layoutLoader ? {element: lazyElement(layoutLoader)} : {}),
            children,
        });
    }

    return routes;
}
