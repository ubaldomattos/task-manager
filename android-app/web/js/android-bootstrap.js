// Integração com o Android que não existe na versão web.
//
// Botão Voltar: fecha o diálogo aberto (edição ou confirmação de exclusão);
// sem diálogo aberto, sai do aplicativo. Sem este tratamento, o Voltar fecharia
// o app mesmo com um diálogo na tela.

function appPlugin() {
    const cap = window.Capacitor;
    if (cap && typeof cap.registerPlugin === 'function') {
        return cap.registerPlugin('App');
    }
    return cap?.Plugins?.App ?? null;
}

const app = appPlugin();

if (app) {
    app.addListener('backButton', () => {
        const openDialog = document.querySelector('dialog[open]');
        if (openDialog) {
            openDialog.close();
            return;
        }
        app.exitApp();
    }).catch((error) => console.error('Não foi possível tratar o botão Voltar', error));
}
