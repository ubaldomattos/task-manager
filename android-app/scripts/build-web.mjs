// Monta a pasta www/ que o Capacitor empacota no APK.
//
// A interface vem da versão web (src/main/resources/static), que continua
// sendo a única cópia. Por cima dela são aplicados os arquivos específicos do
// Android (android-app/web): o api.js com SQLite local substitui o api.js da
// web. As migrações SQL são copiadas do projeto web
// (src/main/resources/db/migration), para o esquema também ter fonte única.
// Apenas a cópia do index.html em www/ recebe as tags do Android; o original
// da web não é alterado.
//
// Uso: node scripts/build-web.mjs [--poc]
//   --poc  monta apenas a página de prova de conceito (android-app/poc).

import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = join(appDir, '..');

export const paths = {
    staticDir: join(repoDir, 'src', 'main', 'resources', 'static'),
    migrationsDir: join(repoDir, 'src', 'main', 'resources', 'db', 'migration'),
    overlayDir: join(appDir, 'web'),
    pocDir: join(appDir, 'poc'),
    outDir: join(appDir, 'www')
};

const VIEWPORT = /<meta\s+name="viewport"\s+content="[^"]*">/;
const ANDROID_HEAD = [
    '    <link rel="stylesheet" href="css/android.css">',
    '    <script type="module" src="js/android-bootstrap.js"></script>'
].join('\n');

/** Ajusta a cópia do index.html para o aplicativo Android. */
export function adaptIndexHtml(html) {
    if (!VIEWPORT.test(html) || !html.includes('</head>')) {
        throw new Error('index.html da web mudou de estrutura: revise adaptIndexHtml em build-web.mjs.');
    }
    return html
        // viewport-fit=cover habilita env(safe-area-inset-*) usado em android.css.
        .replace(VIEWPORT, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
        .replace('</head>', `${ANDROID_HEAD}\n</head>`);
}

export async function buildWeb({ poc = false, outDir = paths.outDir } = {}) {
    await rm(outDir, { recursive: true, force: true });
    await mkdir(outDir, { recursive: true });

    if (poc) {
        await cp(paths.pocDir, outDir, { recursive: true });
    } else {
        await cp(paths.staticDir, outDir, { recursive: true });
        if (existsSync(paths.overlayDir)) {
            await cp(paths.overlayDir, outDir, { recursive: true });
        }
        const indexFile = join(outDir, 'index.html');
        await writeFile(indexFile, adaptIndexHtml(await readFile(indexFile, 'utf8')));
    }

    const migrationsOut = join(outDir, 'db', 'migration');
    await mkdir(migrationsOut, { recursive: true });
    const migrations = (await readdir(paths.migrationsDir)).filter((name) => /^V\d+__.+\.sql$/.test(name)).sort();
    for (const name of migrations) {
        await cp(join(paths.migrationsDir, name), join(migrationsOut, name));
    }
    // O WebView não lista diretórios: o índice informa quais migrações existem.
    await writeFile(join(migrationsOut, 'index.json'), JSON.stringify(migrations, null, 2));
    return outDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const poc = process.argv.includes('--poc');
    buildWeb({ poc })
        .then((outDir) => console.log(`www/ montada (${poc ? 'prova de conceito' : 'aplicativo'}): ${outDir}`))
        .catch((error) => {
            console.error(error);
            process.exitCode = 1;
        });
}
