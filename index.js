// vite-plugin-milpa — el "laravel-vite-plugin" de milpa (tu mix.js, pero mínimo).
//
// TODO el pegamento backend-integration en UNA llamada en vite.config.js:
//
//     import {milpa} from 'vite-plugin-milpa';
//     export default defineConfig({
//         plugins: [react(), milpa({pwa: {shell: '/spa'}})],
//     });
//
// Qué hace por ti (cada pieza es lo que antes se configuraba a mano):
//   1. base + build.manifest + rollupOptions.input → lo que el helper Jinja
//      vite() de milpa necesita para emitir <link>/<script> hasheados.
//      La base default se DERIVA de la carpeta: surcos/<app> → /vite/<app>/
//      (la misma convención con la que milpa monta cada app — microfrontends).
//   2. HOT-FILE (modelo Laravel): `npm run dev` escribe ./hot con la URL real
//      del dev server y lo borra al apagarse; milpa decide dev/prod por su
//      existencia. Un hot-file POR app: tu equipo en dev, los demás en build.
//   3. PWA opcional (Serwist injectManifest): compila src/sw.js → dist/sw.js
//      ESTÁTICO, precachea el shell del backend, y PREFIJA los entries con la
//      base (gotcha real: salen relativos y 404earían bajo subpath). Solo en
//      build — en dev el SW pelearía con HMR.
//
// Nada es mandatorio: cualquier opción se overridea, o no uses el plugin y
// configura a mano — milpa solo necesita el manifest, la base y el hot-file.

import {writeFileSync, rmSync} from 'node:fs';
import {basename, resolve} from 'node:path';
import {serwist} from '@serwist/vite';

const DEFAULTS = {
    entry: 'src/main.jsx',
    assetsUrl: null,           // null => derivada: /vite/<nombre-de-la-carpeta>
    publicDir: '../../public', // raíz public/ del PROYECTO (estilo Laravel): el build
                               // de cada surco cae en public/<app>/ y milpa monta
                               // public/ completo — relativo a la carpeta de la app.
    hotFile: 'hot',
    pwa: false,                // false | true | {swSrc, swDest, shell, ...}
};

export function milpa(userOptions = {}) {
    const options = {...DEFAULTS, ...userOptions};
    const plugins = [configPlugin(options), hotFilePlugin(options)];
    if (options.pwa) plugins.push(...pwaPlugins(options));
    return plugins;
}

// public/<app> de ESTA app (el outDir del build), relativo al root del frontend.
function resolveOutDir(options, root) {
    const appRoot = resolve(root ?? '.');
    return resolve(appRoot, options.publicDir, basename(appRoot));
}

// La base de la app: explícita, o derivada de la carpeta (surcos/<app> → /vite/<app>/).
// ASSET_URL (env, solo build) se antepone a la derivada — el MISMO env var que lee
// el backend milpa en runtime, igual que laravel-vite-plugin: deploy bajo sub-ruta
// de reverse proxy (ASSET_URL=/nombre-reverse) o CDN, sin tocar el vite.config.
// Un assetsUrl explícito toma control total (no se le antepone nada).
function resolveBase(options, root) {
    const assetUrl = (process.env.ASSET_URL ?? '').replace(/\/+$/, '');
    const url = options.assetsUrl ?? `${assetUrl}/vite/${basename(resolve(root ?? '.'))}`;
    return url.endsWith('/') ? url : `${url}/`;
}

// Nombre LEGIBLE para cada chunk, derivado de la ruta del módulo que lo origina
// (su facade): con file-routing casi todas las páginas se llaman index.jsx y
// Rollup nombra por basename → un desfile de "index-<hash>.js" indistinguibles.
// pages/acerca.jsx → acerca · modules/tienda/pages/productos/[id].jsx →
// tienda-productos-id · _layout → tienda-layout. Los segmentos ruido
// (src/modules/pages) se omiten; chunks sin facade (compartidos/vendor) caen
// al default [name] de Rollup.
function chunkName(facadeModuleId) {
    if (!facadeModuleId) return null;
    const match = facadeModuleId.split('?')[0].match(/\/src\/(.+)\.(jsx|tsx|js|ts)$/);
    if (!match) return null;
    const name = match[1]
        .split('/')
        .filter((segment) => segment !== 'modules' && segment !== 'pages')
        .map((segment) => segment.replace(/^\[(.+)\]$/, '$1').replace(/^_/, ''))
        .filter(Boolean)
        .join('-');
    return name || null;
}

function configPlugin(options) {
    return {
        name: 'milpa:config',
        config(config, {command}) {
            return {
                // En dev la base es '/' (los módulos salen del dev server);
                // en build es donde milpa servirá dist/ (los chunks se
                // referencian entre sí con esta base).
                base: command === 'build' ? resolveBase(options, config.root) : '/',
                build: {
                    manifest: true,
                    rollupOptions: {
                        input: options.entry,
                        output: {
                            chunkFileNames(chunkInfo) {
                                const name = chunkName(chunkInfo.facadeModuleId);
                                return name ? `assets/${name}-[hash].js` : 'assets/[name]-[hash].js';
                            },
                        },
                    },
                    // El build cae en public/<app> del PROYECTO (como mix.js a
                    // public/ en Laravel). emptyOutDir explícito: Vite no limpia
                    // solo los outDir fuera del root del frontend.
                    outDir: resolveOutDir(options, config.root),
                    emptyOutDir: true,
                },
            };
        },
        configResolved(config) {
            // El root REAL queda disponible para los demás sub-plugins (el
            // manifestTransform de la PWA lo necesita y corre fuera de un hook
            // con config a la mano).
            options._root = config.root;
        },
    };
}

function hotFilePlugin(options) {
    let hotPath = options.hotFile;
    return {
        name: 'milpa:hot-file',
        configResolved(config) {
            hotPath = resolve(config.root, options.hotFile);
        },
        configureServer(server) {
            server.httpServer?.once('listening', () => {
                const address = server.httpServer.address();
                const host = typeof address === 'object' && address.address !== '::' && address.address !== '0.0.0.0'
                    ? address.address
                    : 'localhost';
                writeFileSync(hotPath, `http://${host}:${address.port}`);
            });
            const clean = () => {
                rmSync(hotPath, {force: true});
                process.exit();
            };
            process.once('SIGINT', clean);
            process.once('SIGTERM', clean);
            process.once('exit', () => rmSync(hotPath, {force: true}));
        },
    };
}

function pwaPlugins(options) {
    const pwa = options.pwa === true ? {} : options.pwa;
    const raw = serwist({
        swSrc: pwa.swSrc ?? 'src/sw.js',
        swDest: pwa.swDest ?? 'sw.js',
        // Mismo destino que el build (public/<app>); se calcula desde el cwd del
        // frontend (el gestor corre los scripts con cwd = carpeta de la app).
        globDirectory: pwa.globDirectory ?? resolveOutDir(options, '.'),
        injectionPoint: 'self.__SW_MANIFEST',
        rollupFormat: 'iife',
        // El shell HTML lo sirve el backend (no está en dist/): precachearlo da
        // cold-start offline y el fallback de documentos del sw.js.
        ...(pwa.shell ? {additionalPrecacheEntries: [{url: pwa.shell, revision: `${Date.now()}`}]} : {}),
        // GOTCHA: los entries salen RELATIVOS y resuelven contra la URL del SW
        // → 404 bajo subpath. Se prefijan con la base real.
        manifestTransforms: [
            (entries) => ({
                manifest: entries.map((entry) => (
                    entry.url.startsWith('/') ? entry : {...entry, url: `${resolveBase(options, options._root)}${entry.url}`}
                )),
            }),
        ],
    });
    // El SW solo se genera en BUILD: en dev serviría assets stale y pelearía
    // con HMR. `apply: 'build'` es el switch idiomático de Vite para esto.
    // El override va DESPUÉS del spread: el sub-plugin dev de serwist trae su
    // propio `apply: 'serve'` y con el orden invertido pisaría el nuestro —
    // su middleware quedaba vivo en dev SIN el plugin principal que inicializa
    // `ctx.options`, y tronaba en cada request del dev server.
    return (Array.isArray(raw) ? raw : [raw]).map((plugin) => ({...plugin, apply: 'build'}));
}
