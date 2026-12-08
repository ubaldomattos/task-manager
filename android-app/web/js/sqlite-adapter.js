// Adaptador entre task-store.js e o plugin @capacitor-community/sqlite.
// O plugin é obtido do objeto window.Capacitor injetado pelo Capacitor no
// aparelho, sem bundler.

const DATABASE = 'taskmanager';

function getPlugin(name) {
    const cap = window.Capacitor;
    if (cap && typeof cap.registerPlugin === 'function') {
        return cap.registerPlugin(name);
    }
    if (cap?.Plugins?.[name]) {
        return cap.Plugins[name];
    }
    throw new Error(`Plugin ${name} indisponível.`);
}

/** Abre (criando se necessário) o banco local e devolve o adaptador. */
export async function openSqliteAdapter() {
    const sqlite = getPlugin('CapacitorSQLite');
    const existing = await sqlite.isConnection({ database: DATABASE, readonly: false }).catch(() => ({ result: false }));
    if (!existing?.result) {
        // O esquema é versionado pelas migrações (task-store.js), não pelo "version" do plugin.
        await sqlite.createConnection({
            database: DATABASE,
            encrypted: false,
            mode: 'no-encryption',
            version: 1,
            readonly: false
        });
    }
    const open = await sqlite.isDBOpen({ database: DATABASE, readonly: false }).catch(() => ({ result: false }));
    if (!open?.result) {
        await sqlite.open({ database: DATABASE, readonly: false });
    }

    return {
        async executeScript(sql) {
            await sqlite.execute({ database: DATABASE, statements: sql, transaction: true, readonly: false });
        },
        async run(sql, params) {
            const result = await sqlite.run({
                database: DATABASE,
                statement: sql,
                values: params,
                transaction: true,
                readonly: false
            });
            return { changes: result?.changes?.changes ?? 0, lastId: result?.changes?.lastId ?? 0 };
        },
        async query(sql, params) {
            const result = await sqlite.query({ database: DATABASE, statement: sql, values: params, readonly: false });
            return result?.values ?? [];
        }
    };
}
