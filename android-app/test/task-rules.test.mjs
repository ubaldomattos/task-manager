import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
    ValidationError,
    formatTimestamp,
    isIsoDate,
    isIsoMonth,
    javaTrim,
    newTaskDetails,
    normalizeDescription,
    normalizeTitle,
    validateCompletionRequest,
    validateCreateRequest,
    validateUpdateRequest
} from '../web/js/task-rules.js';
import { caseText, ruleCases } from './support.mjs';

const cases = ruleCases();
const label = (item) => JSON.stringify(item).slice(0, 90);

describe('Paridade com a versão web (task-rules-cases.json)', () => {
    for (const item of cases.domainTitle) {
        test(`título: ${label(item)}`, () => {
            const input = caseText(item.input);
            if (item.error) {
                assert.throws(() => normalizeTitle(input), { name: 'ValidationError', message: item.error });
            } else {
                assert.equal(normalizeTitle(input), caseText(item.expected));
            }
        });
    }

    for (const item of cases.domainDescription) {
        test(`descrição: ${label(item)}`, () => {
            const input = caseText(item.input);
            if (item.error) {
                assert.throws(() => normalizeDescription(input), { name: 'ValidationError', message: item.error });
            } else {
                assert.equal(normalizeDescription(input), caseText(item.expected));
            }
        });
    }

    for (const item of cases.createRequest) {
        test(`cadastro: ${label(item)}`, () => {
            const request = Object.fromEntries(Object.entries(item.request).map(([key, value]) => [key, caseText(value)]));
            let errors = {};
            try {
                validateCreateRequest(request);
            } catch (error) {
                assert.ok(error instanceof ValidationError);
                errors = error.fieldErrors;
            }
            assert.deepEqual(errors, item.errors);
        });
    }
});

describe('Regras complementares', () => {
    test('trim do Java remove apenas caracteres até U+0020', () => {
        assert.equal(javaTrim('\u0001 a \t'), 'a');
        assert.equal(javaTrim('\u2003a\u2003'), '\u2003a\u2003');
    });

    test('a mensagem junta os erros de todos os campos', () => {
        assert.throws(() => validateCreateRequest({ title: ' ', scheduledDate: null }), {
            message: 'O título é obrigatório. A data da tarefa é obrigatória.'
        });
    });

    test('edição valida título e descrição, mas não a data', () => {
        assert.doesNotThrow(() => validateUpdateRequest({ title: 'Novo', description: null }));
        assert.throws(() => validateUpdateRequest({ title: '' }), { message: 'O título é obrigatório.' });
    });

    test('conclusão exige um booleano', () => {
        assert.doesNotThrow(() => validateCompletionRequest(true));
        assert.doesNotThrow(() => validateCompletionRequest(false));
        for (const value of [undefined, null, 'true', 1]) {
            assert.throws(() => validateCompletionRequest(value), { message: 'Informe se a tarefa está concluída.' });
        }
    });

    test('nova tarefa exige data', () => {
        assert.throws(() => newTaskDetails('Título', null, null), { message: 'A data da tarefa é obrigatória.' });
        assert.deepEqual(newTaskDetails(' A ', '  ', '2025-03-10'),
            { title: 'A', description: null, scheduledDate: '2025-03-10' });
    });

    test('datas de auditoria no formato do LocalDateTimeTextConverter', () => {
        assert.equal(formatTimestamp(new Date(2026, 1, 3, 4, 5, 6, 7)), '2026-02-03T04:05:06.007');
    });

    test('valida datas e meses ISO', () => {
        assert.ok(isIsoDate('2024-02-29'));
        assert.ok(!isIsoDate('2025-02-29'));
        assert.ok(!isIsoDate('10/03/2025'));
        assert.ok(isIsoMonth('2025-12'));
        assert.ok(!isIsoMonth('2025-13'));
    });
});
