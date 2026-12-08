// Versão Android do js/api.js da interface web.
//
// Mantém o mesmo contrato (taskApi com os mesmos métodos, formatos e mensagens),
// mas grava no SQLite do aparelho em vez de chamar a API REST. O build
// (scripts/build-web.mjs) coloca este arquivo no lugar do api.js da web.

import { openSqliteAdapter } from './sqlite-adapter.js';
import { createTaskService, TaskNotFoundError } from './task-service.js';
import { createTaskStore, migrate } from './task-store.js';
import { MESSAGES, ValidationError } from './task-rules.js';

export class ApiError extends Error {
    constructor(message, fieldErrors = {}) {
        super(message);
        this.name = 'ApiError';
        this.fieldErrors = fieldErrors;
    }
}

async function loadMigrations() {
    const index = await fetch('db/migration/index.json').then((response) => response.json());
    return Promise.all(index.map(async (fileName) => ({
        fileName,
        sql: await fetch(`db/migration/${fileName}`).then((response) => response.text())
    })));
}

let servicePromise = null;

function service() {
    if (!servicePromise) {
        servicePromise = (async () => {
            const adapter = await openSqliteAdapter();
            await migrate(adapter, await loadMigrations());
            return createTaskService(createTaskStore(adapter));
        })();
        // Se a abertura falhar, a próxima operação tenta de novo.
        servicePromise.catch(() => { servicePromise = null; });
    }
    return servicePromise;
}

async function call(operation) {
    try {
        return await operation(await service());
    } catch (error) {
        if (error instanceof ValidationError) {
            throw new ApiError(error.message, error.fieldErrors);
        }
        if (error instanceof TaskNotFoundError) {
            throw new ApiError(error.message);
        }
        console.error('Erro inesperado no armazenamento local', error);
        throw new ApiError(MESSAGES.unexpected);
    }
}

export const taskApi = {
    listByDate: (isoDate) => call((tasks) => tasks.findByDate(isoDate)),
    summarizeMonth: (isoMonth) => call((tasks) => tasks.summarizeMonth(isoMonth)),
    create: (task) => call((tasks) => tasks.create(task)),
    update: (id, task) => call((tasks) => tasks.update(id, task)),
    setCompleted: (id, completed) => call((tasks) => tasks.changeCompletion(id, completed)),
    remove: (id) => call(async (tasks) => { await tasks.delete(id); return null; })
};
