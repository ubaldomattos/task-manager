// Testa o api.js do Android de ponta a ponta, como a interface o usa:
// plugin SQLite simulado sobre node:sqlite (mesmos métodos e formatos do
// @capacitor-community/sqlite) e fetch das migrações, como no aparelho.

import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { createNodeAdapter, migrationsDir, repoDir } from './support.mjs';

function fakeSqlitePlugin() {
    const connections = new Map();
    const open = new Set();
    const adapterOf = (database) => {
        if (!open.has(database)) {
            throw new Error(`Banco ${database} não está aberto.`);
        }
        return connections.get(database);
    };
    return {
        calls: [],
        async isConnection({ database }) { return { result: connections.has(database) }; },
        async createConnection({ database }) {
            if (connections.has(database)) throw new Error('Connection already exists');
            connections.set(database, createNodeAdapter());
        },
        async isDBOpen({ database }) { return { result: open.has(database) }; },
        async open({ database }) { open.add(database); },
        async execute({ database, statements }) {
            await adapterOf(database).executeScript(statements);
            return { changes: { changes: 0 } };
        },
        async run({ database, statement, values }) {
            const result = await adapterOf(database).run(statement, values);
            return { changes: { changes: result.changes, lastId: result.lastId } };
        },
        async query({ database, statement, values }) {
            return { values: await adapterOf(database).query(statement, values) };
        }
    };
}

let taskApi;

before(async () => {
    const plugin = fakeSqlitePlugin();
    globalThis.window = { Capacitor: { registerPlugin: (name) => (name === 'CapacitorSQLite' ? plugin : null) } };
    const migrations = readdirSync(migrationsDir).filter((name) => name.endsWith('.sql'));
    globalThis.fetch = async (url) => {
        const fileName = String(url).replace('db/migration/', '');
        const body = fileName === 'index.json'
            ? JSON.stringify(migrations)
            : readFileSync(join(migrationsDir, fileName), 'utf8');
        return { json: async () => JSON.parse(body), text: async () => body };
    };
    ({ taskApi } = await import('../web/js/api.js'));
});

describe('Contrato do taskApi', () => {
    test('expõe os mesmos métodos do api.js da web', async () => {
        const web = readFileSync(join(repoDir, 'src', 'main', 'resources', 'static', 'js', 'api.js'), 'utf8');
        const webMethods = [...web.matchAll(/^\s{4}(\w+): \(/gm)].map((match) => match[1]).sort();
        assert.deepEqual(Object.keys(taskApi).sort(), webMethods);
    });

    test('executa o fluxo completo com os formatos esperados pela interface', async () => {
        const created = await taskApi.create({ title: 'Reunião às 9h', description: 'Pauta: orçamento', scheduledDate: '2026-11-21' });
        assert.deepEqual(Object.keys(created).sort(),
            ['completed', 'createdAt', 'description', 'id', 'scheduledDate', 'title', 'updatedAt']);
        assert.equal(created.title, 'Reunião às 9h');

        const listed = await taskApi.listByDate('2026-11-21');
        assert.deepEqual(listed.map((task) => task.id), [created.id]);

        assert.deepEqual(await taskApi.summarizeMonth('2026-11'), [{ date: '2026-11-21', total: 1, pending: 1 }]);
        assert.equal((await taskApi.setCompleted(created.id, true)).completed, true);
        assert.equal((await taskApi.update(created.id, { title: 'Reunião', description: '' })).description, null);
        assert.equal(await taskApi.remove(created.id), null);
        assert.deepEqual(await taskApi.listByDate('2026-11-21'), []);
    });

    test('converte erros em ApiError com as mensagens da web', async () => {
        await assert.rejects(taskApi.create({ title: '  ', scheduledDate: '2026-11-21' }), (error) =>
            error.name === 'ApiError'
            && error.message === 'O título é obrigatório.'
            && error.fieldErrors.title === 'O título é obrigatório.');
        await assert.rejects(taskApi.remove(12345), { name: 'ApiError', message: 'Tarefa 12345 não encontrada.' });
    });
});
