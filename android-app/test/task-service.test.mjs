import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createTaskService, TaskNotFoundError } from '../web/js/task-service.js';
import { createTaskStore, migrate } from '../web/js/task-store.js';
import { ValidationError } from '../web/js/task-rules.js';
import { createNodeAdapter, projectMigrations, steppingClock } from './support.mjs';

async function freshService() {
    const adapter = createNodeAdapter();
    await migrate(adapter, projectMigrations());
    return createTaskService(createTaskStore(adapter), steppingClock());
}

describe('Fluxo completo (equivalente ao TaskFlowIntegrationTest da web)', () => {
    test('cadastra, edita, conclui e exclui', async () => {
        const tasks = await freshService();

        const created = await tasks.create({ title: 'Ir ao mercado', description: 'Leite e café', scheduledDate: '2025-06-15' });
        assert.equal(created.id, 1);
        assert.equal(created.completed, false);
        assert.equal(created.createdAt, '2026-01-15T09:30:00.000');
        assert.equal(created.updatedAt, created.createdAt);

        assert.deepEqual((await tasks.findByDate('2025-06-15')).map((task) => task.title), ['Ir ao mercado']);
        assert.deepEqual(await tasks.summarizeMonth('2025-06'), [{ date: '2025-06-15', total: 1, pending: 1 }]);

        const edited = await tasks.update(created.id, { title: 'Ir ao supermercado', description: '' });
        assert.equal(edited.title, 'Ir ao supermercado');
        assert.equal(edited.description, null);
        assert.equal(edited.scheduledDate, '2025-06-15');
        assert.equal(edited.createdAt, created.createdAt);
        assert.ok(edited.updatedAt > created.updatedAt);

        const done = await tasks.changeCompletion(created.id, true);
        assert.equal(done.completed, true);
        assert.deepEqual(await tasks.summarizeMonth('2025-06'), [{ date: '2025-06-15', total: 1, pending: 0 }]);

        await tasks.delete(created.id);
        assert.deepEqual(await tasks.findByDate('2025-06-15'), []);
        await assert.rejects(tasks.delete(created.id), TaskNotFoundError);
    });
});

describe('Regras do serviço', () => {
    test('normaliza título e descrição no cadastro', async () => {
        const tasks = await freshService();
        const created = await tasks.create({ title: '  Estudar  ', description: '   ', scheduledDate: '2025-03-10' });
        assert.equal(created.title, 'Estudar');
        assert.equal(created.description, null);
    });

    test('recusa cadastro inválido sem gravar nada', async () => {
        const tasks = await freshService();
        await assert.rejects(tasks.create({ title: ' ', scheduledDate: '2025-03-10' }),
            (error) => error instanceof ValidationError && error.fieldErrors.title === 'O título é obrigatório.');
        await assert.rejects(tasks.create({ title: 'X', scheduledDate: '10/03/2025' }),
            { message: 'O corpo da requisição está mal formado ou contém valores inválidos.' });
        assert.deepEqual(await tasks.findByDate('2025-03-10'), []);
    });

    test('edição sem mudança não altera a data de atualização (como o Hibernate)', async () => {
        const tasks = await freshService();
        const created = await tasks.create({ title: 'Tarefa', description: 'desc', scheduledDate: '2025-03-10' });
        const same = await tasks.update(created.id, { title: ' Tarefa ', description: 'desc' });
        assert.equal(same.updatedAt, created.updatedAt);
        const unchanged = await tasks.changeCompletion(created.id, false);
        assert.equal(unchanged.updatedAt, created.updatedAt);
    });

    test('título que passa na validação da requisição mas fica vazio no domínio', async () => {
        const tasks = await freshService();
        await assert.rejects(tasks.create({ title: '\u2003', scheduledDate: '2025-03-10' }),
            { message: 'O título da tarefa é obrigatório.' });
    });

    test('tarefa inexistente gera a mesma mensagem da web', async () => {
        const tasks = await freshService();
        await assert.rejects(tasks.update(99, { title: 'x' }), { message: 'Tarefa 99 não encontrada.' });
        await assert.rejects(tasks.changeCompletion(99, true), { message: 'Tarefa 99 não encontrada.' });
        await assert.rejects(tasks.delete(99), { message: 'Tarefa 99 não encontrada.' });
    });

    test('valida a situação de conclusão antes de procurar a tarefa', async () => {
        const tasks = await freshService();
        await assert.rejects(tasks.changeCompletion(99, undefined), { message: 'Informe se a tarefa está concluída.' });
    });

    test('resume fevereiro de ano bissexto até o dia 29', async () => {
        const tasks = await freshService();
        await tasks.create({ title: 'Último dia', scheduledDate: '2024-02-29' });
        assert.deepEqual(await tasks.summarizeMonth('2024-02'), [{ date: '2024-02-29', total: 1, pending: 1 }]);
    });

    test('recusa parâmetros de data e mês inválidos', async () => {
        const tasks = await freshService();
        await assert.rejects(tasks.findByDate('2025-13-01'), { message: "O valor do parâmetro 'date' é inválido." });
        await assert.rejects(tasks.summarizeMonth('2025-13'), { message: "O valor do parâmetro 'month' é inválido." });
    });
});
