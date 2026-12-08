import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createTaskStore, migrate, parseMigrationName } from '../web/js/task-store.js';
import { createNodeAdapter, projectMigrations } from './support.mjs';

async function freshStore() {
    const adapter = createNodeAdapter();
    await migrate(adapter, projectMigrations());
    return { adapter, store: createTaskStore(adapter) };
}

function task(overrides = {}) {
    return {
        title: 'Tarefa',
        description: null,
        scheduledDate: '2025-03-10',
        completed: false,
        createdAt: '2025-03-01T09:00:00.000',
        updatedAt: '2025-03-01T09:00:00.000',
        ...overrides
    };
}

describe('Migrações', () => {
    test('aplicam o mesmo esquema V1 da versão web', async () => {
        const { adapter } = await freshStore();
        const columns = await adapter.query('PRAGMA table_info(tasks)', []);
        assert.deepEqual(columns.map((column) => [column.name, column.type, column.notnull]), [
            ['id', 'INTEGER', 0],
            ['title', 'TEXT', 1],
            ['description', 'TEXT', 0],
            ['scheduled_date', 'TEXT', 1],
            ['completed', 'INTEGER', 1],
            ['created_at', 'TEXT', 1],
            ['updated_at', 'TEXT', 1]
        ]);
        const indexes = await adapter.query("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'tasks'", []);
        assert.ok(indexes.some((index) => index.name === 'idx_tasks_scheduled_date'));
    });

    test('são aplicadas uma única vez', async () => {
        const adapter = createNodeAdapter();
        assert.deepEqual(await migrate(adapter, projectMigrations()), [1]);
        assert.deepEqual(await migrate(adapter, projectMigrations()), []);
        const rows = await adapter.query('SELECT version, name FROM schema_version', []);
        assert.deepEqual(rows, [{ version: 1, name: 'criar tabela tasks' }]);
    });

    test('aplicam novas versões em ordem, sem repetir as antigas', async () => {
        const adapter = createNodeAdapter();
        await migrate(adapter, projectMigrations());
        const v2 = { fileName: 'V2__adicionar_coluna.sql', sql: 'ALTER TABLE tasks ADD COLUMN priority INTEGER;' };
        assert.deepEqual(await migrate(adapter, [...projectMigrations(), v2]), [2]);
        const columns = await adapter.query('PRAGMA table_info(tasks)', []);
        assert.ok(columns.some((column) => column.name === 'priority'));
    });

    test('uma migração com erro é desfeita inteira', async () => {
        const adapter = createNodeAdapter();
        await migrate(adapter, projectMigrations());
        const broken = {
            fileName: 'V2__quebrada.sql',
            sql: 'CREATE TABLE extra (id INTEGER); INSERT INTO tabela_inexistente VALUES (1);'
        };
        await assert.rejects(migrate(adapter, [...projectMigrations(), broken]));
        const tables = await adapter.query("SELECT name FROM sqlite_master WHERE name = 'extra'", []);
        assert.equal(tables.length, 0);
        const versions = await adapter.query('SELECT version FROM schema_version', []);
        assert.deepEqual(versions.map((row) => row.version), [1]);
    });

    test('rejeitam nomes fora da convenção do Flyway', () => {
        assert.deepEqual(parseMigrationName('V12__criar_algo.sql'), { version: 12, name: 'criar algo' });
        assert.throws(() => parseMigrationName('criar.sql'));
    });
});

describe('Consultas', () => {
    test('lista o dia com pendentes primeiro e, em cada grupo, pela ordem de criação', async () => {
        const { store } = await freshStore();
        await store.insert(task({ title: 'Concluída', completed: true }));
        await store.insert(task({ title: 'Pendente 1' }));
        await store.insert(task({ title: 'Outro dia', scheduledDate: '2025-03-11' }));
        await store.insert(task({ title: 'Pendente 2' }));

        const tasks = await store.findByDate('2025-03-10');
        assert.deepEqual(tasks.map((item) => item.title), ['Pendente 1', 'Pendente 2', 'Concluída']);
        assert.equal(tasks[2].completed, true);
    });

    test('conta total e pendentes por dia dentro do intervalo', async () => {
        const { store } = await freshStore();
        await store.insert(task({ scheduledDate: '2025-02-28' }));
        await store.insert(task({ scheduledDate: '2025-03-01' }));
        await store.insert(task({ scheduledDate: '2025-03-01', completed: true }));
        await store.insert(task({ scheduledDate: '2025-03-31' }));
        await store.insert(task({ scheduledDate: '2025-04-01' }));

        assert.deepEqual(await store.countByDayBetween('2025-03-01', '2025-03-31'), [
            { date: '2025-03-01', total: 2, pending: 1 },
            { date: '2025-03-31', total: 1, pending: 1 }
        ]);
    });

    test('grava conclusão como 0/1 e devolve booleano', async () => {
        const { adapter, store } = await freshStore();
        const id = await store.insert(task({ completed: true }));
        const [row] = await adapter.query('SELECT completed FROM tasks WHERE id = ?', [id]);
        assert.equal(row.completed, 1);
        assert.equal((await store.findById(id)).completed, true);
    });

    test('as restrições CHECK do banco recusam dados inválidos', async () => {
        const { store } = await freshStore();
        await assert.rejects(store.insert(task({ title: '' })));
        await assert.rejects(store.insert(task({ title: 'a'.repeat(121) })));
        await assert.rejects(store.insert(task({ description: 'b'.repeat(1001) })));
    });

    test('exclui e informa quantas linhas foram afetadas', async () => {
        const { store } = await freshStore();
        const id = await store.insert(task());
        assert.equal(await store.delete(id), 1);
        assert.equal(await store.findById(id), null);
        assert.equal(await store.delete(id), 0);
    });
});

describe('Persistência', () => {
    test('os dados continuam no arquivo após fechar e reabrir o banco', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'taskmanager-'));
        const file = join(dir, 'taskmanager.db');
        try {
            const first = createNodeAdapter(file);
            await migrate(first, projectMigrations());
            const id = await createTaskStore(first).insert(task({ title: 'Ceia de Natal', scheduledDate: '2025-12-24' }));
            first.close();

            const second = createNodeAdapter(file);
            assert.deepEqual(await migrate(second, projectMigrations()), []);
            const reopened = await createTaskStore(second).findById(id);
            second.close();
            assert.equal(reopened.title, 'Ceia de Natal');
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
