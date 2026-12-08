// Utilitários de teste: adaptador SQLite real (node:sqlite), migrações e casos compartilhados.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
export const repoDir = join(appDir, '..');
export const migrationsDir = join(repoDir, 'src', 'main', 'resources', 'db', 'migration');

/** Mesmo contrato do adaptador do aparelho (sqlite-adapter.js), sobre node:sqlite. */
export function createNodeAdapter(path = ':memory:') {
    const db = new DatabaseSync(path);
    return {
        db,
        async executeScript(sql) {
            db.exec('BEGIN');
            try {
                db.exec(sql);
                db.exec('COMMIT');
            } catch (error) {
                db.exec('ROLLBACK');
                throw error;
            }
        },
        async run(sql, params) {
            const result = db.prepare(sql).run(...params);
            return { changes: Number(result.changes), lastId: Number(result.lastInsertRowid) };
        },
        async query(sql, params) {
            return db.prepare(sql).all(...params).map((row) => ({ ...row }));
        },
        close() {
            db.close();
        }
    };
}

/** Migrações reais do projeto web, no formato aceito por migrate(). */
export function projectMigrations() {
    return readdirSync(migrationsDir)
        .filter((name) => /^V\d+__.+\.sql$/.test(name))
        .map((fileName) => ({ fileName, sql: readFileSync(join(migrationsDir, fileName), 'utf8') }));
}

/** Casos de regra compartilhados com o JUnit (TaskRulesParityTest). */
export function ruleCases() {
    return JSON.parse(readFileSync(join(repoDir, 'src', 'test', 'resources', 'task-rules-cases.json'), 'utf8'));
}

/** Expande {"repeat": s, "times": n}. */
export function caseText(value) {
    if (value && typeof value === 'object') {
        return value.repeat.repeat(value.times);
    }
    return value;
}

/** Relógio controlado: cada chamada avança 1 segundo a partir da data inicial. */
export function steppingClock(start = new Date(2026, 0, 15, 9, 30, 0, 0)) {
    let current = start.getTime();
    return () => {
        const value = new Date(current);
        current += 1000;
        return value;
    };
}
