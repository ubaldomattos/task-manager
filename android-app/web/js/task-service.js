// Casos de uso das tarefas na versão Android (equivalente ao TaskServiceImpl).
// Combina as regras (task-rules.js) com o acesso a dados (task-store.js).

import {
    MESSAGES,
    ValidationError,
    formatTimestamp,
    isIsoDate,
    isIsoMonth,
    newTaskDetails,
    normalizeDescription,
    normalizeTitle,
    validateCompletionRequest,
    validateCreateRequest,
    validateUpdateRequest
} from './task-rules.js';

export class TaskNotFoundError extends Error {
    constructor(id) {
        super(MESSAGES.notFound(id));
        this.name = 'TaskNotFoundError';
        this.taskId = id;
    }
}

function lastDayOfMonth(isoMonth) {
    const [year, month] = isoMonth.split('-').map(Number);
    const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${isoMonth}-${String(day).padStart(2, '0')}`;
}

function requireDate(value, parameter) {
    if (!isIsoDate(value)) {
        throw new ValidationError('Requisição inválida', `O valor do parâmetro '${parameter}' é inválido.`);
    }
}

/**
 * @param store  resultado de createTaskStore
 * @param now    relógio; injetável para testes
 */
export function createTaskService(store, now = () => new Date()) {
    async function findTask(id) {
        const task = await store.findById(id);
        if (!task) {
            throw new TaskNotFoundError(id);
        }
        return task;
    }

    return {
        async findByDate(date) {
            requireDate(date, 'date');
            return store.findByDate(date);
        },

        async summarizeMonth(month) {
            if (!isIsoMonth(month)) {
                throw new ValidationError('Requisição inválida', "O valor do parâmetro 'month' é inválido.");
            }
            return store.countByDayBetween(`${month}-01`, lastDayOfMonth(month));
        },

        async create(request) {
            validateCreateRequest(request);
            if (!isIsoDate(request.scheduledDate)) {
                // Na web, uma data inválida no corpo falha na leitura do JSON (HttpMessageNotReadable).
                throw new ValidationError('Requisição inválida',
                    'O corpo da requisição está mal formado ou contém valores inválidos.');
            }
            const details = newTaskDetails(request.title, request.description, request.scheduledDate);
            const timestamp = formatTimestamp(now());
            const id = await store.insert({ ...details, completed: false, createdAt: timestamp, updatedAt: timestamp });
            return store.findById(id);
        },

        /** Só grava (e renova updatedAt) se algo mudou, como o Hibernate com @PreUpdate. */
        async update(id, request) {
            validateUpdateRequest(request);
            const task = await findTask(id);
            const title = normalizeTitle(request.title);
            const description = normalizeDescription(request.description);
            if (title !== task.title || description !== task.description) {
                await store.updateDetails(id, title, description, formatTimestamp(now()));
            }
            return store.findById(id);
        },

        async changeCompletion(id, completed) {
            validateCompletionRequest(completed);
            const task = await findTask(id);
            if (task.completed !== completed) {
                await store.updateCompletion(id, completed, formatTimestamp(now()));
            }
            return store.findById(id);
        },

        async delete(id) {
            await findTask(id);
            await store.delete(id);
        }
    };
}
