// Monta a pasta www/ que o Capacitor empacota no APK.
//
// A interface vem da versão web (src/main/resources/static), que continua
// sendo a única cópia. Por cima dela são aplicados os arquivos específicos do
// Android (android-app/web), e as migrações SQL são copiadas do projeto web
// (src/main/resources/db/migration), para o esquema também ter fonte única.
//
// Uso: node scripts/build-web.mjs [--poc]
//   --poc  monta apenas a página de prova de conceito (android-app/poc).

import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = join(appDir, '..');
const outDir = join(appDir, 'www');

const staticDir = join(repoDir, 'src', 'main', 'resources', 'static');
const migrationsDir = join(repoDir, 'src', 'main', 'resources', 'db', 'migration');
const overlayDir = join(appDir, 'web');
const pocDir = join(appDir, 'poc');

async function main() {
    const poc = process.argv.includes('--poc');
    await rm(outDir, { recursive: true, force: true });
    await mkdir(outDir, { recursive: true });

    if (poc) {
        await cp(pocDir, outDir, { recursive: true });
    } else {
        await cp(staticDir, outDir, { recursive: true });
        if (existsSync(overlayDir)) {
            await cp(overlayDir, outDir, { recursive: true });
        }
    }

    const migrationsOut = join(outDir, 'db', 'migration');
    await mkdir(migrationsOut, { recursive: true });
    const migrations = (await readdir(migrationsDir)).filter((name) => /^V\d+__.+\.sql$/.test(name)).sort();
    for (const name of migrations) {
        await cp(join(migrationsDir, name), join(migrationsOut, name));
    }
    // O WebView não lista diretórios: o índice informa quais migrações existem.
    await writeFile(join(migrationsOut, 'index.json'), JSON.stringify(migrations, null, 2));

    console.log(`www/ montada (${poc ? 'prova de conceito' : 'aplicativo'}): ${outDir}`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
