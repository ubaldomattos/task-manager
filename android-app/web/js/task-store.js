// Acesso ao SQLite das tarefas: migrações e consultas.
//
// Não conhece o plugin do Capacitor. Recebe um adaptador com três operações:
//   executeScript(sql)       executa vários comandos de forma atômica (transação)
//   run(sql, params)          executa um comando e devolve { changes, lastId }
//   query(sql, params)        devolve as linhas como objetos
// Isso permite testar todo o SQL no computador (node:sqlite) e usar o plugin no aparelho.

const SCHEMA_VERSION_TABLE = `CREATE TABLE IF NOT EXISTS schema_version (
    version    INTEGER PRIMARY KEY,
    name       TEXT    NOT NULL,
    applied_at TEXT    NOT NULL
);`;

const SELECT_COLUMNS = 'id, title, description, scheduled_date, completed, created_at, updated_at';

/**
 * Lê "V<n>__<nome>.sql" e devolve { version, name }.
 * Segue a convenção de nomes do Flyway usada na versão web.
 */
export function parseMigrationName(fileName) {
    const match = /^V(\d+)__(.+)\.sql$/.exec(fileName);
    if (!match) {
        throw new Error(`Nome de migração inválido: ${fileName}`);
    }
    return { version: Number(match[1]), name: match[2].replace(/_/g, ' ') };
}

function escapeSqlText(value) {
    return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Aplica, em ordem de versão, as migrações ainda não registradas em schema_version.
 * Cada migração roda em uma transação junto com o próprio registro: ou entra inteira, ou não entra.
 *
 * @param adapter     adaptador SQLite
 * @param migrations  lista de { fileName, sql }
 * @param now         relógio (Date) usado no registro
 * @returns versões aplicadas nesta execução
 */
export async function migrate(adapter, migrations, now = () => new Date()) {
    await adapter.executeScript(SCHEMA_VERSION_TABLE);
    const applied = new Set((await adapter.query('SELECT version FROM schema_version', []))
        .map((row) => Number(row.version)));

    const pending = migrations
        .map((migration) => ({ ...migration, ...parseMigrationName(migration.fileName) }))
        .sort((a, b) => a.version - b.version)
        .filter((migration) => !applied.has(migration.version));

    for (const migration of pending) {
        const record = `INSERT INTO schema_version (version, name, applied_at) VALUES (`
            + `${migration.version}, ${escapeSqlText(migration.name)}, ${escapeSqlText(now().toISOString())});`;
        await adapter.executeScript(`${migration.sql.trim()}\n${record}`);
    }
    return pending.map((migration) => migration.version);
}

function toTask(row) {
    return {
        id: Number(row.id),
        title: row.title,
        description: row.description ?? null,
        scheduledDate: row.scheduled_date,
        completed: Number(row.completed) === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

export function createTaskStore(adapter) {
    return {
        async findById(id) {
            const rows = await adapter.query(`SELECT ${SELECT_COLUMNS} FROM tasks WHERE id = ?`, [id]);
            return rows.length > 0 ? toTask(rows[0]) : null;
        },

        /** Pendentes primeiro; em cada grupo, na ordem de criação (findByScheduledDateOrderByCompletedAscIdAsc). */
        async findByDate(date) {
            const rows = await adapter.query(
                `SELECT ${SELECT_COLUMNS} FROM tasks WHERE scheduled_date = ? ORDER BY completed ASC, id ASC`,
                [date]);
            return rows.map(toTask);
        },

        /** Total e pendentes por dia no intervalo (countByDayBetween). */
        async countByDayBetween(start, end) {
            const rows = await adapter.query(
                `SELECT scheduled_date AS date,
                        count(*) AS total,
                        sum(CASE WHEN completed = 0 THEN 1 ELSE 0 END) AS pending
                   FROM tasks
                  WHERE scheduled_date BETWEEN ? AND ?
                  GROUP BY scheduled_date
                  ORDER BY scheduled_date`,
                [start, end]);
            return rows.map((row) => ({ date: row.date, total: Number(row.total), pending: Number(row.pending) }));
        },

        async insert(task) {
            const result = await adapter.run(
                `INSERT INTO tasks (title, description, scheduled_date, completed, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [task.title, task.description, task.scheduledDate, task.completed ? 1 : 0, task.createdAt, task.updatedAt]);
            return Number(result.lastId);
        },

        async updateDetails(id, title, description, updatedAt) {
            await adapter.run(
                'UPDATE tasks SET title = ?, description = ?, updated_at = ? WHERE id = ?',
                [title, description, updatedAt, id]);
        },

        async updateCompletion(id, completed, updatedAt) {
            await adapter.run(
                'UPDATE tasks SET completed = ?, updated_at = ? WHERE id = ?',
                [completed ? 1 : 0, updatedAt, id]);
        },

        async delete(id) {
            const result = await adapter.run('DELETE FROM tasks WHERE id = ?', [id]);
            return Number(result.changes);
        }
    };
}
