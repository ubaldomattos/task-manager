import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { adaptIndexHtml, buildWeb, paths } from '../scripts/build-web.mjs';

let outDir;

before(async () => {
    outDir = mkdtempSync(join(tmpdir(), 'taskmanager-www-'));
    await buildWeb({ outDir });
});

after(() => rmSync(outDir, { recursive: true, force: true }));

describe('Montagem da interface do aplicativo (www/)', () => {
    test('usa o api.js do Android no lugar do api.js da web', () => {
        const api = readFileSync(join(outDir, 'js', 'api.js'), 'utf8');
        assert.match(api, /openSqliteAdapter/);
        assert.doesNotMatch(api, /\/api\/tasks/);
    });

    test('mantém os demais arquivos da interface web sem alteração', () => {
        for (const file of ['js/app.js', 'js/calendar.js', 'js/task-panel.js', 'js/theme.js', 'css/styles.css']) {
            assert.equal(readFileSync(join(outDir, file), 'utf8'), readFileSync(join(paths.staticDir, file), 'utf8'), file);
        }
    });

    test('adapta apenas a cópia do index.html', () => {
        const html = readFileSync(join(outDir, 'index.html'), 'utf8');
        assert.match(html, /viewport-fit=cover/);
        assert.match(html, /css\/android\.css/);
        assert.match(html, /js\/android-bootstrap\.js/);
        assert.doesNotMatch(readFileSync(join(paths.staticDir, 'index.html'), 'utf8'), /android/);
    });

    test('inclui as migrações do projeto web e o índice delas', () => {
        const index = JSON.parse(readFileSync(join(outDir, 'db', 'migration', 'index.json'), 'utf8'));
        assert.deepEqual(index, ['V1__criar_tabela_tasks.sql']);
        assert.ok(existsSync(join(outDir, 'db', 'migration', 'V1__criar_tabela_tasks.sql')));
    });

    test('não leva páginas externas: nenhum recurso é carregado da internet', () => {
        const html = readFileSync(join(outDir, 'index.html'), 'utf8');
        assert.doesNotMatch(html, /(src|href)="https?:/);
    });

    test('falha se a estrutura do index.html da web mudar', () => {
        assert.throws(() => adaptIndexHtml('<html><body></body></html>'));
    });
});
