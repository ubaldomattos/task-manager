# Aplicativo Android

O Task Manager também existe como aplicativo Android, instalável por um arquivo APK, sem a Play Store. O aplicativo funciona **totalmente offline**: a interface fica dentro do APK e as tarefas são gravadas em um banco SQLite no próprio celular. Ele não pede permissão de acesso à internet.

A versão web (Spring Boot) continua igual e independente. As duas versões compartilham a interface, o esquema do banco e as regras de negócio, mas não compartilham os dados: as tarefas do celular ficam no celular.

## Como funciona

```mermaid
flowchart LR
    S["src/main/resources/static<br/>(interface da web)"] --> B["scripts/build-web.mjs"]
    O["android-app/web<br/>(api.js com SQLite, android.css, botão Voltar)"] --> B
    M["src/main/resources/db/migration<br/>(V1__criar_tabela_tasks.sql)"] --> B
    B --> W["android-app/www"] --> C["Capacitor (cap sync)"] --> A["APK"]
```

- A interface vem da pasta da versão web. O build monta uma cópia em `android-app/www` e substitui só o `js/api.js` por uma versão que grava no SQLite local, com o mesmo contrato e as mesmas mensagens da API REST.
- As migrações do banco são as mesmas da web (pasta `db/migration`). No celular, elas são aplicadas em ordem na abertura do app e registradas na tabela `schema_version`.
- As regras de validação estão em `android-app/web/js/task-rules.js`. O arquivo `src/test/resources/task-rules-cases.json` é testado pelo JUnit (`TaskRulesParityTest`) e pelos testes JavaScript, o que impede que as regras das duas versões divirjam.

## Estrutura

```
android-app/
├── package.json             dependências (Capacitor 8, plugin SQLite, plugin App)
├── capacitor.config.json    identificador br.com.taskmanager.app
├── scripts/build-web.mjs    monta www/ a partir da versão web
├── web/                     arquivos exclusivos do Android
│   ├── js/api.js            mesmo contrato do api.js da web, com SQLite
│   ├── js/task-rules.js     regras de negócio (paridade com Task.java e os DTOs)
│   ├── js/task-store.js     SQL e migrações
│   ├── js/task-service.js   casos de uso (equivalente ao TaskServiceImpl)
│   ├── js/sqlite-adapter.js ponte com o plugin @capacitor-community/sqlite
│   ├── js/android-bootstrap.js  botão Voltar
│   └── css/android.css      áreas seguras da tela
├── test/                    testes (node --test, com SQLite real)
└── android/                 projeto nativo Android (Gradle)
```

## Pré-requisitos para gerar o APK

| Ferramenta | Versão |
|---|---|
| JDK | 21 |
| Node.js | 24 ou mais recente |
| Android SDK | Platform 36, Build-Tools e Platform-Tools (instalados pelo Android Studio ou pelo SDK Manager) |

Variável de ambiente `ANDROID_HOME` apontando para a pasta do SDK. O Gradle é baixado pelo próprio projeto (`gradlew`).

Em redes com proxy, configure o proxy do npm (`npm config set proxy ...`) e do Gradle (`systemProp.http.proxyHost` e `systemProp.https.proxyHost` em `~/.gradle/gradle.properties`).

## Gerar o APK de teste

Na pasta `android-app`:

```bash
npm install
npm test                      # testes das regras, do SQL e do contrato
npm run sync                  # monta www/ e copia para o projeto Android
cd android
./gradlew assembleDebug       # Windows: gradlew.bat assembleDebug
```

O APK fica em `android-app/android/app/build/outputs/apk/debug/app-debug.apk`.

O APK de teste (debug) é assinado com a chave de depuração do computador que o gerou. Ele pode ser atualizado por outro APK de teste **gerado no mesmo computador**.

## Gerar uma versão nova

1. Faça as mudanças na interface da web, nas regras ou nas migrações, como de costume. Se as regras mudarem, atualize `task-rules-cases.json` e `android-app/web/js/task-rules.js`.
2. Aumente a versão em `android-app/android/app/build.gradle`:
   - `versionCode`: número inteiro, **sempre maior** que o da versão instalada;
   - `versionName`: o número exibido ao usuário, por exemplo `1.1`.
3. Rode `npm test` (em `android-app`) e `mvn test` (na raiz).
4. Gere o APK, como na seção anterior.

Para mudar o modelo de dados, crie uma migração nova `V2__descricao.sql` em `src/main/resources/db/migration`. Ela vale para a web (Flyway) e para o Android. Nunca altere uma migração que já foi publicada.

## Instalar no celular

1. Leve o arquivo `.apk` para o celular: por e-mail (se o anexo `.apk` for bloqueado, envie compactado em `.zip`), por cabo USB ou por um serviço de arquivos.
2. Toque no arquivo. O Android pede para permitir **"Instalar apps desconhecidos"** para o aplicativo usado na instalação (e-mail, navegador ou "Meus Arquivos"). Permita.
3. Se o Play Protect mostrar "App não verificado", toque em **Mais detalhes > Instalar mesmo assim**. O aviso aparece porque o app não veio da Play Store.
4. Abra o **Task Manager**.

### Atualizar sem perder as tarefas

- Instale o APK novo **por cima**, sem desinstalar o anterior. O Android preserva o banco de dados.
- A atualização só funciona se o APK novo tiver **a mesma assinatura** do instalado e um `versionCode` maior.
- **Desinstalar apaga todas as tarefas do celular.**

## Dados e backup

- As tarefas ficam no armazenamento interno do aplicativo, inacessível a outros apps.
- O backup automático do Android está ativo (`android:allowBackup="true"`). Se o backup do Google estiver ligado no celular, o banco pode ser restaurado ao trocar de aparelho.
- Não há sincronização entre o celular e a versão web.

## Requisitos do celular

- Android 7.0 ou mais recente.
- Android System WebView (ou Chrome) na versão 88 ou mais recente, atualizado pela Play Store. A interface usa recursos que não existem em WebViews mais antigos.

## Testes

- **Automáticos:** `npm test` em `android-app` cobre as regras, a paridade com a web, o SQL contra um SQLite real (`node:sqlite`), as migrações, a persistência em arquivo, o contrato do `api.js` e a montagem de `www/`.
- **No celular:** roteiro em [ANDROID_TESTES.md](ANDROID_TESTES.md).
