// Regras de negócio das tarefas na versão Android.
//
// Reproduzem as regras da versão web (Java), que continuam sendo a referência:
//   - validação da requisição: CreateTaskRequest / UpdateTaskRequest / CompletionRequest
//     (@NotBlank, @Size, @NotNull do Bean Validation);
//   - regras do domínio: br.com.taskmanager.task.domain.Task.
// O arquivo src/test/resources/task-rules-cases.json é testado nos dois lados
// (JUnit e node --test) para impedir que as regras divergam.

export const TITLE_MAX_LENGTH = 120;
export const DESCRIPTION_MAX_LENGTH = 1000;

export const MESSAGES = Object.freeze({
    titleRequired: 'O título é obrigatório.',
    titleTooLong: `O título deve ter no máximo ${TITLE_MAX_LENGTH} caracteres.`,
    descriptionTooLong: `A descrição deve ter no máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`,
    dateRequired: 'A data da tarefa é obrigatória.',
    completedRequired: 'Informe se a tarefa está concluída.',
    domainTitleRequired: 'O título da tarefa é obrigatório.',
    domainTitleTooLong: `O título deve ter no máximo ${TITLE_MAX_LENGTH} caracteres.`,
    domainDescriptionTooLong: `A descrição deve ter no máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`,
    domainDateRequired: 'A data da tarefa é obrigatória.',
    invalidData: 'Dados inválidos',
    unexpected: 'Ocorreu um erro inesperado. Tente novamente em instantes.',
    notFound: (id) => `Tarefa ${id} não encontrada.`
});

// Character.isWhitespace do Java (usado por String.strip/isBlank). Diferente do
// trim() do JavaScript: espaços não separáveis (U+00A0, U+2007, U+202F) NÃO contam.
const JAVA_WHITESPACE = '\\t\\n\\u000B\\f\\r\\u001C-\\u001F \\u1680\\u2000-\\u2006\\u2008-\\u200A\\u2028\\u2029\\u205F\\u3000';
const STRIP = new RegExp(`^[${JAVA_WHITESPACE}]+|[${JAVA_WHITESPACE}]+$`, 'g');
const BLANK = new RegExp(`^[${JAVA_WHITESPACE}]*$`);

/** String.strip() do Java. */
export function javaStrip(value) {
    return value.replace(STRIP, '');
}

/** String.isBlank() do Java. */
export function javaIsBlank(value) {
    return BLANK.test(value);
}

/** String.trim() do Java: remove caracteres com código até U+0020. */
export function javaTrim(value) {
    let start = 0;
    let end = value.length;
    while (start < end && value.charCodeAt(start) <= 0x20) start++;
    while (end > start && value.charCodeAt(end - 1) <= 0x20) end--;
    return value.slice(start, end);
}

/** @NotBlank do Hibernate Validator: nulo ou vazio após String.trim(). */
function isBlankForBeanValidation(value) {
    return value == null || javaTrim(String(value)).length === 0;
}

export class ValidationError extends Error {
    /**
     * @param {string} title      título do problema (Problem Details)
     * @param {string} message    detalhe exibido ao usuário
     * @param {Object<string,string>} fieldErrors mensagens por campo
     */
    constructor(title, message, fieldErrors = {}) {
        super(message);
        this.name = 'ValidationError';
        this.title = title;
        this.fieldErrors = fieldErrors;
    }
}

function fail(errors) {
    const messages = Object.values(errors);
    if (messages.length > 0) {
        throw new ValidationError(MESSAGES.invalidData, messages.join(' '), errors);
    }
}

function validateTitleAndDescription(request, errors) {
    if (isBlankForBeanValidation(request.title)) {
        errors.title = MESSAGES.titleRequired;
    } else if (String(request.title).length > TITLE_MAX_LENGTH) {
        errors.title = MESSAGES.titleTooLong;
    }
    if (request.description != null && String(request.description).length > DESCRIPTION_MAX_LENGTH) {
        errors.description = MESSAGES.descriptionTooLong;
    }
}

/** Validação de CreateTaskRequest (antes das regras do domínio). */
export function validateCreateRequest(request) {
    const errors = {};
    validateTitleAndDescription(request ?? {}, errors);
    if (request?.scheduledDate == null) {
        errors.scheduledDate = MESSAGES.dateRequired;
    }
    fail(errors);
}

/** Validação de UpdateTaskRequest. */
export function validateUpdateRequest(request) {
    const errors = {};
    validateTitleAndDescription(request ?? {}, errors);
    fail(errors);
}

/** Validação de CompletionRequest. */
export function validateCompletionRequest(completed) {
    if (typeof completed !== 'boolean') {
        fail({ completed: MESSAGES.completedRequired });
    }
}

/** Task.normalizeTitle. */
export function normalizeTitle(title) {
    const normalized = title == null ? '' : javaStrip(String(title));
    if (normalized.length === 0) {
        throw new ValidationError(MESSAGES.invalidData, MESSAGES.domainTitleRequired);
    }
    if (normalized.length > TITLE_MAX_LENGTH) {
        throw new ValidationError(MESSAGES.invalidData, MESSAGES.domainTitleTooLong);
    }
    return normalized;
}

/** Task.normalizeDescription. */
export function normalizeDescription(description) {
    if (description == null || javaIsBlank(String(description))) {
        return null;
    }
    const normalized = javaStrip(String(description));
    if (normalized.length > DESCRIPTION_MAX_LENGTH) {
        throw new ValidationError(MESSAGES.invalidData, MESSAGES.domainDescriptionTooLong);
    }
    return normalized;
}

/** Construtor de Task: valida a data e normaliza título e descrição. */
export function newTaskDetails(title, description, scheduledDate) {
    if (scheduledDate == null) {
        throw new ValidationError(MESSAGES.invalidData, MESSAGES.domainDateRequired);
    }
    return {
        title: normalizeTitle(title),
        description: normalizeDescription(description),
        scheduledDate
    };
}

/** Datas de auditoria: hora local, precisão de milissegundos (LocalDateTimeTextConverter). */
export function formatTimestamp(date) {
    const pad = (value, size = 2) => String(value).padStart(size, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
        + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
        + `.${pad(date.getMilliseconds(), 3)}`;
}

/** Valida datas no formato ISO yyyy-MM-dd (LocalDate). */
export function isIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Valida meses no formato yyyy-MM (YearMonth). */
export function isIsoMonth(value) {
    return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
