// Prova de conceito: valida no aparelho os riscos R2, R3 e R4 do plano e
// a gravação no SQLite local antes da implementação definitiva.

const list = document.getElementById('results');

function report(status, text) {
    const item = document.createElement('li');
    item.className = status;
    item.textContent = text;
    list.append(item);
}

function plugin(name) {
    const cap = window.Capacitor;
    if (cap && typeof cap.registerPlugin === 'function') {
        return { api: cap.registerPlugin(name), via: 'Capacitor.registerPlugin' };
    }
    if (cap && cap.Plugins && cap.Plugins[name]) {
        return { api: cap.Plugins[name], via: 'Capacitor.Plugins' };
    }
    return null;
}

async function testSqlite(sqlite) {
    const database = 'poc_taskmanager';
    try {
        await sqlite.createConnection({ database, encrypted: false, mode: 'no-encryption', version: 1, readonly: false });
    } catch (error) {
        report('info', `createConnection: ${error.message} (normal se a conexão já existia)`);
    }
    await sqlite.open({ database, readonly: false });
    await sqlite.execute({
        database,
        readonly: false,
        transaction: true,
        statements: `CREATE TABLE IF NOT EXISTS launches (
                         id INTEGER PRIMARY KEY AUTOINCREMENT,
                         opened_at TEXT NOT NULL CHECK (length(opened_at) > 0));`
    });
    const inserted = await sqlite.run({
        database,
        readonly: false,
        transaction: true,
        statement: 'INSERT INTO launches (opened_at) VALUES (?)',
        values: [new Date().toISOString()]
    });
    report('ok', `INSERT executado, id gerado: ${inserted?.changes?.lastId}`);

    const result = await sqlite.query({
        database,
        readonly: false,
        statement: 'SELECT count(*) AS total, min(opened_at) AS first FROM launches',
        values: []
    });
    const row = result.values[0];
    report('ok', `Aberturas registradas no SQLite: ${row.total} (primeira em ${row.first})`);
    if (row.total > 1) {
        report('ok', 'Os dados persistiram entre aberturas do app.');
    } else {
        report('info', 'Primeira abertura. Feche o app e abra de novo: o número deve subir para 2.');
    }

    try {
        await sqlite.execute({ database, readonly: false, transaction: true, statements: "INSERT INTO launches (opened_at) VALUES ('');" });
        report('fail', 'A restrição CHECK não foi aplicada.');
    } catch {
        report('ok', 'Restrição CHECK do SQLite aplicada (gravação inválida recusada).');
    }
}

async function main() {
    const cap = window.Capacitor;
    report(cap ? 'ok' : 'fail', `window.Capacitor disponível: ${Boolean(cap)}`);
    if (!cap) {
        return;
    }
    report('info', `Plataforma: ${cap.getPlatform?.()} | nativo: ${cap.isNativePlatform?.()}`);

    const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent);
    const version = chrome ? Number(chrome[1]) : 0;
    report(version >= 88 ? 'ok' : 'fail', `Versão do WebView (Chrome): ${version || 'desconhecida'} (mínimo 88)`);
    report('info', `Rede: navigator.onLine = ${navigator.onLine}. Para testar sem internet, ative o modo avião e reabra o app.`);

    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top);bottom:0;padding-bottom:env(safe-area-inset-bottom)';
    document.body.append(probe);
    const top = probe.getBoundingClientRect().height;
    const bottom = parseFloat(getComputedStyle(probe).paddingBottom);
    probe.remove();
    report('info', `Área segura: topo ${top}px, base ${bottom}px. O título acima deve estar abaixo da barra de status.`);

    const sqlite = plugin('CapacitorSQLite');
    if (!sqlite) {
        report('fail', 'Plugin CapacitorSQLite inacessível sem bundler.');
    } else {
        report('ok', `Plugin CapacitorSQLite acessado via ${sqlite.via}`);
        try {
            await testSqlite(sqlite.api);
        } catch (error) {
            report('fail', `SQLite: ${error.message}`);
        }
    }

    const app = plugin('App');
    if (!app) {
        report('fail', 'Plugin App inacessível sem bundler.');
        return;
    }
    report('ok', `Plugin App acessado via ${app.via}`);
    try {
        await app.api.addListener('backButton', () => report('ok', 'Botão Voltar interceptado pelo app.'));
        report('info', 'Toque no botão Voltar do Android: deve aparecer uma linha nova, e o app não deve fechar.');
    } catch (error) {
        report('fail', `Listener do botão Voltar: ${error.message}`);
    }
    document.getElementById('back-test').addEventListener('click', () => {
        report('info', 'Agora use o botão Voltar do Android (não este botão).');
    });
}

main().catch((error) => report('fail', `Erro inesperado: ${error.message}`));
