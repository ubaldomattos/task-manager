# Plano: Task Manager como aplicativo Android offline

Branch de trabalho: `feature/android-app`. A branch `main` não é alterada durante este trabalho.

## Situação

| Etapa | Situação |
|---|---|
| 1. Análise e planejamento | Concluída e aprovada |
| 2. Preparação | Em andamento: projeto Capacitor criado, build do APK funcionando pelo proxy; aguardando o teste da prova de conceito no celular |
| 3. Implementação | Concluída no computador: `api.js` Android ligado à interface real, ajustes de toque (CSS compartilhado), áreas seguras, botão Voltar, ícone e tela de abertura. 62 testes JavaScript e 78 testes JUnit (52 originais e 26 de paridade) passando. Aguardando validação no celular |
| 4. Testes | Não iniciada |
| 5. Geração do APK | Não iniciada |

## Decisões aprovadas

| # | Decisão |
|---|---|
| D1 | O Node 16 continua como versão padrão do sistema, porque outro projeto depende dele. O Android usa um Node 24 LTS portátil em `%LOCALAPPDATA%\Programs\node-v24.23.0-win-x64`, chamado só pelos comandos deste projeto. |
| D2 | O Android Studio e o Android SDK serão instalados pelo usuário, sem administrador. Se não for possível, o trabalho aguarda liberação da TI. |
| D3 | Os testes no aparelho rodam em um Samsung Galaxy A07 (SM-A075M, Android 17, One UI 9.0) do usuário. Não há emulador. O Kiro roda em uma máquina acessada por área de trabalho remota, sem acesso ao USB do celular. Por isso, o APK é gerado nesta máquina, enviado por e-mail (compactado em `.zip` se o anexo `.apk` for bloqueado) e instalado pelo usuário, que executa um roteiro de testes manual. A automação via `adb` sai do plano. |
| D4 | Os ajustes para toque ficam no CSS compartilhado, dentro de `@media (pointer: coarse)`. Isso melhora a versão web em celulares e não afeta o desktop, que usa `pointer: fine`. |
| D5 | O backup automático do Android fica ativo (`android:allowBackup="true"`), permitindo restaurar as tarefas ao trocar de celular. |
| D6 | O teste de paridade de regras é adicionado aos testes da versão web (`task-rules-cases.json` e um teste JUnit). Só acrescenta testes; não altera código de produção. |

## Plano de rollback

Se a versão Android não puder ser concluída, o projeto volta a ser exatamente o que está na `main`:

1. Todo o trabalho fica na branch `feature/android-app`. Ela não é mesclada na `main` antes da aprovação final.
2. Para desfazer, basta não mesclar e apagar a branch, local e remota: `git branch -D feature/android-app` e `git push origin --delete feature/android-app`.
3. As ferramentas instaladas nesta máquina podem ser removidas sem afetar o resto do sistema:
   - Node 24 portátil: `%LOCALAPPDATA%\Programs\node-v24.23.0-win-x64`;
   - Android Studio, SDK, caches do Studio, do Gradle e do npm: tudo dentro de `E:\Android` (ver seção 10);
   - variável de usuário `GRADLE_USER_HOME`, que deve ser removida junto com a pasta.

## 1. Diagnóstico da arquitetura atual

O sistema é um monólito Spring Boot com duas partes bem separadas:

```mermaid
flowchart LR
    UI["Interface (static/)<br/>app.js, calendar.js, task-panel.js,<br/>theme.js, feedback.js, dates.js"] -->|"taskApi (api.js)"| API["API REST /api/tasks"]
    API --> SVC[TaskServiceImpl] --> ENT["Task (regras)"]
    SVC --> REPO[TaskRepository] --> DB[(SQLite via Flyway V1)]
```

Toda a comunicação da interface com o backend passa por um único objeto, `taskApi` (`js/api.js`), com seis métodos: `listByDate`, `summarizeMonth`, `create`, `update`, `setCompleted` e `remove`. Os erros chegam como `ApiError(message, fieldErrors)`. O `TaskPanel` recebe esse objeto por injeção em `app.js`, e nenhum outro módulo chama `fetch`. Trocar HTTP por SQLite exige substituir só esse módulo.

Regras de negócio, hoje no servidor:

| Regra | Local no código |
|---|---|
| Título obrigatório, sem espaços nas bordas, até 120 caracteres | `Task.normalizeTitle` e `@NotBlank`/`@Size` nos DTOs |
| Descrição opcional, até 1000 caracteres; só espaços vira `null` | `Task.normalizeDescription` |
| Tarefa nasce pendente; a data não muda depois | Construtor de `Task`, `updatable = false` |
| Lista do dia: pendentes primeiro, depois por id | `findByScheduledDateOrderByCompletedAscIdAsc` |
| Resumo do mês: total e pendentes por dia | `countByDayBetween` |
| Datas de auditoria em texto `yyyy-MM-ddTHH:mm:ss.SSS`, hora local | `@PrePersist`/`@PreUpdate` e `LocalDateTimeTextConverter` |
| Mensagens de erro em português | DTOs, `Task` e `GlobalExceptionHandler` |

O esquema está em `V1__criar_tabela_tasks.sql` (tabela `tasks`, índice por data e restrições `CHECK`). É SQL puro do SQLite e pode ser reutilizado no Android sem alteração.

A documentação confere com o código. Duas afirmações ainda não foram medidas: largura mínima de 320 px (RNF08) e contraste de 4,5:1 (RNF09). Elas serão verificadas nos testes do Android.

## 2. Inventário das funcionalidades

Funcionalidades que o Android precisa manter:

- Calendário com 6 semanas fixas; dias do mês vizinho são clicáveis e trocam o mês.
- Botões de mês anterior e próximo, e botão "Hoje".
- Destaque do dia atual e do dia selecionado.
- Marcadores: azul com pendências, verde com tudo concluído; legenda.
- Navegação do calendário pelas setas do teclado, com troca automática de mês.
- Painel com a data por extenso e o contador "N tarefas · M concluídas".
- Cadastro com título e descrição; `Enter` envia; campo vazio destacado.
- Edição em diálogo modal (`Esc` cancela) e exclusão com confirmação.
- Conclusão por checkbox ou clique no título, com reordenação imediata.
- Tarefa concluída riscada, com cor atenuada e fundo diferente.
- Mensagens temporárias de sucesso e erro.
- Respostas fora de ordem são descartadas: a lista e o resumo ignoram dados de um dia ou mês que não está mais na tela.
- Tema claro e escuro, aplicado antes da renderização, seguindo o sistema no primeiro acesso e salvo depois.
- Acessibilidade: rótulos ARIA, `aria-live`, foco visível e `prefers-reduced-motion`.

## 3. Arquitetura proposta

```mermaid
flowchart TB
    subgraph Shared["Interface compartilhada (src/main/resources/static)"]
        UI[app.js, calendar.js, task-panel.js, theme.js, feedback.js, dates.js]
    end
    UI -->|"contrato taskApi"| WEB["api.js (web)<br/>fetch → Spring Boot"]
    UI -->|"contrato taskApi"| AND["api.js (Android)<br/>mesmo contrato"]
    AND --> RULES["task-rules.js<br/>regras + mensagens"]
    AND --> STORE["task-store.js<br/>SQL das operações"]
    STORE --> ADP["sqlite-adapter.js"] --> PLG["Plugin SQLite (Capacitor)"] --> DBA[(SQLite no aparelho)]
    MIG["V1__criar_tabela_tasks.sql<br/>(fonte única)"] -.->|copiado no build| STORE
    WEB --> SB[Spring Boot + SQLite]
```

- **Versão web:** sem mudança no Spring Boot, na API e no fluxo de execução. A única alteração na interface compartilhada são os ajustes de toque da decisão D4.
- **Versão Android:** o Capacitor empacota a interface no APK e a serve localmente, sem rede. No pacote, `js/api.js` é substituído por uma versão com o mesmo contrato, que grava no SQLite local. O Spring Boot não roda no aparelho.

Alternativas descartadas:

- **Detectar a plataforma em tempo de execução** no `api.js` da web: alteraria o código web e levaria código do Android ao navegador.
- **Plugin nativo em Java reaproveitando `Task`:** `Task` é uma entidade JPA, depende de `@PrePersist` e de métodos com visibilidade de pacote, e usa métodos como `String.strip()`, ausentes em versões antigas do Android.
- **PWA:** não gera APK e usaria IndexedDB, não SQLite.

## 4. Compartilhamento do frontend

1. `src/main/resources/static` continua sendo a única cópia da interface.
2. Um script Node sem dependências (`android-app/scripts/build-web.mjs`) monta a pasta `www/` do Capacitor:
   - copia `static/`;
   - sobrepõe os arquivos do Android (`js/api.js`, módulos novos e `css/android.css`);
   - copia as migrações de `src/main/resources/db/migration`;
   - inclui `android.css` no `index.html` copiado.
3. O contrato do `taskApi` (métodos, formatos e mensagens de erro) fica documentado e coberto por testes.
4. Ajustes para toque, no CSS compartilhado (D4): alvos de pelo menos 48 px nos dias e nos botões de editar e excluir, dentro de `@media (pointer: coarse)`.
5. Só no Android (`android.css` e `android-bootstrap.js`): margens de área segura e botão "voltar", que fecha o diálogo aberto antes de sair do app.

As regras de validação passam a existir em Java (web) e em JavaScript (Android), porque são dois ambientes de execução. Para evitar divergência, elas ficam em um único módulo, `task-rules.js`, e um arquivo de casos compartilhado (`task-rules-cases.json`, com entradas e mensagens esperadas) é testado pelo JUnit e pelos testes JavaScript (D6).

## 5. Armazenamento SQLite

- **Plugin:** `@capacitor-community/sqlite`. A alternativa, um plugin próprio sobre `SQLiteOpenHelper`, elimina uma dependência, mas a manutenção passa a ser nossa.
- **Camadas:** `sqlite-adapter.js` expõe `execute`, `query` e `run`. `task-store.js` contém o SQL e não depende do adaptador concreto, o que permite testá-lo no computador.
- **Esquema idêntico ao da web:** mesma tabela, colunas, `CHECK`, índice, formato ISO das datas e booleano em 0/1.
- **Migrações:** os arquivos `V<n>__*.sql` são aplicados em ordem na abertura do banco. A tabela `schema_version` registra os já aplicados, cada um em uma transação. Uma evolução futura é um novo `V2__...sql`, válido para as duas versões.
- **Atualizações:** o banco fica no armazenamento interno do app, que o Android preserva ao atualizar, desde que o APK novo use a mesma chave de assinatura (risco R5).
- **Backup (D5):** com o backup automático ativo, o Android pode copiar o banco para a conta Google do usuário e restaurá-lo em outro celular.
- **`localStorage`:** não guarda tarefas. Continua guardando só a preferência de tema, como na web.

## 6. Dependências e ferramentas

| Item | Situação | Ação |
|---|---|---|
| JDK 21.0.2 | OK | Compatível com o Android Gradle Plugin atual |
| Node.js | Node 16 global (mantido); Node 24.23.0 LTS portátil instalado para o Android | Nenhuma |
| Android Studio | O 2023.1 instalado em `C:\Program Files` é antigo para o AGP atual e não será usado | Usuário extrai a versão ZIP atual em `E:\Android` (ver seção 10) |
| Android SDK / `adb` | Não instalado | Usuário instala em `E:\Android\Sdk` (ver seção 10) |
| Espaço em disco | C: com cerca de 5 GB livres; E: com cerca de 50 GB | Tudo o que é grande vai para `E:\Android` |
| Celular | Do usuário, com depuração USB | Ver seção 10 |
| Proxy | Sem configuração para npm e Gradle | Configurar `proxy.prodemge.gov.br:8080` fora do repositório |

Pacotes npm: `@capacitor/core`, `@capacitor/cli` (desenvolvimento), `@capacitor/android`, `@capacitor-community/sqlite` e `@capacitor/app`. Sem bundler nem framework: os plugins são acessados pelo `window.Capacitor` injetado pelo Capacitor (a confirmar, risco R2). Testes com `node --test` e o módulo `node:sqlite` do Node 24, sem dependências extras.

## 7. Estrutura de diretórios

```
task-manager/
├── src/main/resources/static/css/styles.css   alterado: ajustes de toque (D4)
├── src/test/resources/task-rules-cases.json   NOVO (D6)
├── src/test/java/.../TaskRulesParityTest.java NOVO (D6)
├── docs/
│   ├── ANDROID_PLANO.md          este documento
│   └── ANDROID.md                NOVO: gerar e instalar o APK
├── README.md                     seção nova com link para docs/ANDROID.md
└── android-app/                  NOVO
    ├── package.json, package-lock.json
    ├── capacitor.config.json     appId br.com.taskmanager.app, webDir "www"
    ├── .gitignore                node_modules, www, builds, keystore
    ├── scripts/
    │   ├── build-web.mjs
    │   └── device-test.mjs
    ├── web/
    │   ├── js/api.js
    │   ├── js/task-rules.js
    │   ├── js/task-store.js
    │   ├── js/sqlite-adapter.js
    │   ├── js/android-bootstrap.js
    │   └── css/android.css
    ├── test/
    └── android/                  projeto nativo gerado pelo Capacitor
        └── app/src/main/res/     ícone adaptativo (vetor) e PNGs
```

O ícone parte do `favicon.svg`: versão vetorial para o ícone adaptativo e PNGs gerados pelo Edge headless.

## 8. Etapas e complexidade

| Etapa | Conteúdo | Complexidade |
|---|---|---|
| 2. Preparação | Ferramentas, proxy, criação de `android-app/` com Capacitor e plugin, prova de conceito dos riscos R1 a R3 | Alta, por causa do ambiente corporativo |
| 3. Implementação | Regras, store, migrações, `api.js` Android, script de build, ajustes de toque, área segura, botão voltar, ícone, remoção da permissão `INTERNET` | Média |
| 4. Testes | `node --test` (regras, SQL, migrações, contrato), JUnit de paridade, suíte web atual, testes no celular via `adb` e DevTools (CRUD, calendário, temas, persistência após encerrar e reiniciar, modo avião), roteiro manual | Média |
| 5. APK | Assinatura com chave própria, versionamento, `docs/ANDROID.md` | Baixa a média |

## 9. Riscos

| # | Risco | Mitigação |
|---|---|---|
| R1 | Ambiente corporativo: proxy, permissões, bloqueio de USB/ADB | Validar no início da Etapa 2; sem contornos |
| R2 | Plugins sem bundler pelo `window.Capacitor` podem não funcionar | Prova de conceito; alternativa: esbuild só no build Android |
| R3 | Edge-to-edge do Android 15: conteúdo sob a barra de status | Configuração de margens do Capacitor e teste no celular |
| R4 | WebView antigo: o código usa `aspect-ratio` (Chrome 88+), `replaceChildren`, `<dialog>` | Exigir WebView 88+ e documentar |
| R5 | Perda de dados na atualização se a chave de assinatura mudar | Chave de release própria, guardada pelo usuário fora do repositório |
| R6 | Divergência de regras entre Java e JavaScript | Casos compartilhados testados nos dois lados |
| R7 | Backup em nuvem (D5) leva os dados à conta Google do usuário | Aceito pela decisão D5 |
| R8 | Datas de auditoria usam a hora local do aparelho | Mesmo comportamento da web |
| R9 | Desinstalar apaga os dados; não há exportação | Fora do escopo; exportação só com aprovação |
| R10 | O `@capacitor/cli` 8.6.3 (e também o 9.x) depende do `tar` 7.x, que tem vulnerabilidades de severidade alta | O `package.json` força o `tar` 8.1.5 (`overrides`). `npm audit` sem vulnerabilidades e `cap sync` validado. O `tar` só roda no computador de desenvolvimento e não entra no APK |

## Registro da Etapa 2

- Versões: Capacitor 8.6.3 (`core`, `cli`, `android`), `@capacitor/app` 8.1.2 e `@capacitor-community/sqlite` 8.1.1. O Capacitor 9 foi descartado porque o plugin SQLite mais recente foi feito para o Capacitor 8.
- O npm deste projeto usa o registro público `registry.npmjs.org`. O `package-lock.json` não pode apontar para registros internos, porque o repositório é público.
- O projeto nativo usa `minSdk` 24 (Android 7) e `targetSdk`/`compileSdk` 36. O Gradle baixou sozinho, pelo proxy, a plataforma 36 e o Build-Tools 35.
- A permissão `INTERNET` foi removida do manifesto: o aplicativo não tem acesso à rede.
- O plugin SQLite embute a biblioteca SQLCipher. O APK de debug tem cerca de 12,6 MB (8,5 MB compactado em `.zip`).
- Prova de conceito (`android-app/poc`): página que valida no celular o acesso aos plugins sem bundler (R2), as áreas seguras (R3), a versão do WebView (R4), a gravação e a persistência no SQLite, as restrições `CHECK` e o botão Voltar. A pasta será removida depois da validação.

## 10. Preparação do ambiente (pelo usuário)

O disco C: tem pouco espaço livre (cerca de 5 GB). Por isso, tudo o que é grande fica na unidade E: (NTFS, cerca de 50 GB livres), na pasta `E:\Android`. O espaço estimado é de 10 a 12 GB.

| Item | Caminho | Tamanho aproximado |
|---|---|---|
| Android Studio (ZIP extraído) | `E:\Android\android-studio` | 3,5 GB |
| Configuração e caches do Studio | `E:\Android\studio\config` e `E:\Android\studio\system` | 1 a 3 GB |
| Android SDK | `E:\Android\Sdk` | 2 a 3 GB |
| Cache do Gradle | `E:\Android\gradle` (variável `GRADLE_USER_HOME`) | 2 a 4 GB |
| Cache do npm | `E:\Android\npm-cache` (definido nos comandos do projeto) | menos de 0,5 GB |

Passos:

1. Baixar o arquivo **Windows (64-bit) zip** do Android Studio em https://developer.android.com/studio#downloads, salvando direto em `E:\Android`.
2. Extrair o ZIP em `E:\Android`, criando `E:\Android\android-studio`. Depois, apagar o ZIP.
3. Editar `E:\Android\android-studio\bin\idea.properties` e acrescentar no final:
   ```
   idea.config.path=E:/Android/studio/config
   idea.system.path=E:/Android/studio/system
   ```
4. Criar a variável de ambiente **do usuário** `GRADLE_USER_HOME` com o valor `E:\Android\gradle`. Use o menu Iniciar, opção "Editar as variáveis de ambiente para sua conta", que não exige administrador.
5. Executar `E:\Android\android-studio\bin\studio64.exe`. Se o Windows bloquear, é uma restrição da TI.
6. No assistente: proxy manual HTTP `proxy.prodemge.gov.br`, porta `8080`; instalação **Custom**; pasta do SDK `E:\Android\Sdk`; marcar Android SDK, SDK Platform (a mais recente) e Platform-Tools; desmarcar o emulador e o Android Virtual Device.
7. Em **More Actions > SDK Manager > SDK Tools**, marcar Android SDK Build-Tools e Android SDK Command-line Tools (latest).
8. Celular: ativar as Opções do desenvolvedor (tocar 7 vezes em "Número da versão") e a Depuração USB; conectar com cabo de dados e autorizar o computador.
