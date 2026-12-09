# Roteiro de testes no celular (versão Android)

Este roteiro cobre o que os testes automatizados não alcançam, porque depende do aparelho: interface por toque, calendário, temas, persistência depois de fechar o app e de reiniciar o celular, e funcionamento sem internet.

Os testes automatizados (`android-app/test`, executados com `npm test`) já cobrem, no computador e contra um SQLite real: regras de negócio, mensagens de erro, SQL das operações, migrações, persistência em arquivo e o contrato do `api.js`.

## Como registrar o resultado

Para cada passo, anote **OK** ou descreva o que aconteceu. Quando algo der errado, tire uma captura de tela.

Aparelho de referência: Samsung Galaxy A07 (SM-A075M), Android 17, One UI 9.0.

## 1. Instalação e abertura

| # | Ação | Resultado esperado |
|---|---|---|
| 1.1 | Instalar o APK | O ícone azul com o calendário branco aparece com o nome "Task Manager" |
| 1.2 | Abrir o app | A abertura mostra um fundo liso, sem o logo do Capacitor. Depois aparece o calendário do mês atual, com o dia de hoje selecionado e o painel "Sem tarefas" |
| 1.3 | Observar o topo e a base da tela | O título "Task Manager" fica abaixo da barra de status. Nenhum botão fica sob a barra de navegação ou de gestos |
| 1.4 | Girar o celular (se a rotação automática estiver ligada) | O layout se ajusta sem rolagem horizontal |

## 2. Calendário

| # | Ação | Resultado esperado |
|---|---|---|
| 2.1 | Tocar em ‹ e › | O mês muda sem recarregar e sem tela branca |
| 2.2 | Tocar em "Hoje" depois de mudar de mês | Volta ao mês atual com o dia de hoje selecionado |
| 2.3 | Tocar em um dia em cinza (de outro mês) | O calendário vai para o mês daquele dia e o seleciona |
| 2.4 | Tocar em vários dias | Cada toque acerta o dia desejado. O painel mostra a data por extenso |

## 3. Tarefas

| # | Ação | Resultado esperado |
|---|---|---|
| 3.1 | Tocar em "Adicionar tarefa" com o título vazio | O campo fica vermelho e aparece "Informe o título da tarefa." |
| 3.2 | Cadastrar "Reunião às 9h" com a descrição "Pauta: orçamento" | A tarefa aparece na lista. Aparece "Tarefa adicionada.". O dia ganha um ponto azul |
| 3.3 | Cadastrar mais duas tarefas no mesmo dia | Ficam na ordem de cadastro. O contador mostra "3 tarefas · 0 concluídas" |
| 3.4 | Marcar o checkbox da primeira tarefa | Ela fica riscada e vai para o fim da lista. Aparece "Tarefa concluída." |
| 3.5 | Marcar as outras duas | O ponto do dia fica verde |
| 3.6 | Desmarcar uma tarefa | Ela volta para cima. O ponto volta a ficar azul |
| 3.7 | Tocar no lápis de uma tarefa, mudar o título e salvar | O título muda na lista. Aparece "Tarefa atualizada." |
| 3.8 | Abrir a edição e usar o **botão Voltar** do Android | O diálogo fecha e o app continua aberto |
| 3.9 | Tocar na lixeira e depois em "Cancelar" | A tarefa continua na lista |
| 3.10 | Tocar na lixeira e depois em "Excluir" | A tarefa some. Aparece "Tarefa excluída." |
| 3.11 | Abrir a confirmação de exclusão e usar o **botão Voltar** | O diálogo fecha sem excluir |
| 3.12 | Com o teclado aberto no campo de título | O campo e o botão "Adicionar tarefa" continuam acessíveis |

## 4. Temas

| # | Ação | Resultado esperado |
|---|---|---|
| 4.1 | Tocar no botão de tema (lua ou sol) | A interface alterna entre claro e escuro, com textos legíveis |
| 4.2 | Fechar o app e abrir de novo | O último tema escolhido continua ativo |

## 5. Persistência

| # | Ação | Resultado esperado |
|---|---|---|
| 5.1 | Cadastrar uma tarefa, fechar o app pela tela de recentes e abrir de novo | A tarefa continua lá, com a mesma situação (concluída ou pendente) |
| 5.2 | Reiniciar o celular e abrir o app | As tarefas continuam lá |
| 5.3 | Com o app aberto, usar o botão Voltar sem diálogo aberto | O app fecha. Ao abrir de novo, os dados continuam lá |

## 6. Sem internet

| # | Ação | Resultado esperado |
|---|---|---|
| 6.1 | Ativar o modo avião e abrir o app | Tudo funciona igual: cadastrar, editar, concluir, excluir e trocar de mês |
| 6.2 | Desativar o modo avião | Nada muda. O app nunca usa a rede |

## 7. Atualização sem perda de dados

Este passo é feito quando houver uma versão nova do APK.

| # | Ação | Resultado esperado |
|---|---|---|
| 7.1 | Com tarefas cadastradas, instalar o APK novo por cima, sem desinstalar | O Android atualiza o app e as tarefas continuam lá |
