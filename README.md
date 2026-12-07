# NIR API

API REST (Node 20+, Express 4, JavaScript CommonJS) do **NIR – Núcleo Interno de Regulação**: acompanha pacientes e AIHs, exames, consultas e tentativas de contato do call center.

Esta versão é um **esqueleto**: os dados vêm de repositórios **em memória** (com seed fictício). A arquitetura já está pronta para PostgreSQL: trocar a implementação não exige mexer em rotas, controllers nem services.

## Como rodar

```bash
cp .env.example .env     # opcional: os padrões já funcionam
npm install
npm run dev              # node --watch src/server.js
# ou: npm start
```

API em `http://localhost:3000/api/`. Teste de fumaça (sobe a app em porta aleatória e valida as regras): `npm run smoke`.

### Com PostgreSQL

```bash
docker compose up -d     # PostgreSQL 16; aplica db/schema.sql e db/seed.sql na primeira subida
```

Para recriar o banco do zero: `docker compose down -v && docker compose up -d`.
O `db/seed.sql` é **gerado** a partir do seed em memória (`npm run db:seed-sql`), para os dois nunca divergirem.

## Como trocar o repositório em memória pelo de Postgres

1. Suba o banco (`docker compose up -d`) e ajuste `DATABASE_URL` no `.env`.
2. Defina `REPOSITORY=postgres` no `.env`.
3. Implemente os métodos em `src/repositories/postgres/*.repository.js`. Cada método já tem um comentário `TODO` com a consulta SQL de exemplo. Use `getPool()` de `postgres/pool.js` (o `pg` só é carregado quando necessário).
4. Mantenha o **contrato** de `src/repositories/contracts.js`: mesmos nomes de método, mesmos formatos de retorno (camelCase, datas `YYYY-MM-DD`, timestamps ISO). No boot, `repositories/index.js` confere se a implementação tem todos os métodos.
5. Rode `npm run smoke` com `REPOSITORY=postgres` (o smoke altera dados; use um banco de teste).

Os seis repositórios Postgres (pacientes, AIHs, exames, consultas, contatos, checklist) estão implementados.

**Banco já existente?** O `db/schema.sql` só roda na primeira subida. Para atualizar um banco antigo (exames/consultas por AIH, responsável no contato, checklist único por AIH, contatos por AIH), rode **em ordem** e uma vez cada, de preferência após backup:
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/001_exames_consultas_por_aih_operador_checklist.sql` e depois
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_contatos_por_aih.sql` e, por fim,
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/003_agendamento_exames_consultas.sql` (remove `due_date`, cria `scheduled_at` e a regra de agendamento) e depois `.../004_status_aih_fluxo_e_agendamento_exame.sql` (novos status da AIH, renomeia os antigos e passa o agendamento do exame para data e hora) e depois `.../005_auth_perfis_usuarios.sql` (perfis, permissões e usuários; depois rode `npm run user:create-ti` para criar o primeiro TI) e, por fim, `.../008_historico_status_aih.sql` (tabela `aih_status_history` + trigger que registra cada mudança de status; AIHs existentes entram com o status atual, o tempo anterior não é recuperável) e depois `.../009_historico_sync_aihs.sql` (tabela `aih_sync_runs`, histórico das sincronizações com o Oracle) e depois `.../010_itens_agendamento.sql` (tabela `scheduling_items`, itens de agendamento do MV; depois rode `npm run sync:items` uma vez para popular). e depois `.../011_procedimentos_das_aihs.sql` (carga inicial de `procedures_hight_cost` com os procedimentos das AIHs que já estão no banco) e depois `.../012_permissoes_procedimentos.sql` (permissões `procedures.read`/`procedures.write` das rotas `/procedures`) e, por fim, `.../013_historico_status_exames_consultas.sql` (tabelas `exam_status_history` e `consultation_status_history` + triggers que registram lançamento, mudança de status e remoção de exames e consultas; itens existentes entram com o status atual, o tempo anterior não é recuperável; **rode antes de subir esta versão da API**, pois as rotas `/exams/:id/status-history` e `/consultations/:id/status-history` leem essas tabelas) e depois `.../014_cirurgias.sql` (tabela `surgeries` e permissões `surgeries.read`/`surgeries.write` das rotas de cirurgia; **rode antes de subir a API com as rotas `/surgeries`**) e depois `.../015_historico_status_cirurgias.sql` (tabela `surgery_status_history` + trigger `trg_surgeries_status_history`, igual ao de exames e consultas; cirurgias existentes entram com o status atual; **rode antes de subir a API com `/surgeries/:id/status-history`**) e, depois da 016 (perfil Auditor), `.../017_devolucao_checklist.sql` (tabelas `checklist_returns` e `checklist_return_items`, índice único parcial de uma devolução aberta por AIH e permissão `checklist.return` para NIR, Acesso total e TI; **rode antes de subir a API com as rotas `/aihs/:id/checklist/return` e `/aihs/:id/checklist/returns`**; banco novo: já vem no `schema.sql`).
A migração liga os exames/consultas antigos à AIH ambulatorial aberta mais recente do paciente (avisa em `NOTICE` quem tem mais de uma AIH aberta, para conferência) e desfaz tudo se sobrar item sem AIH. A 002 faz o mesmo com os contatos (`aih_id` vira `NOT NULL` e `patient_id` sai da tabela). `GET /aihs?highCost=true|false` filtra por alto custo; o campo vem de `LEFT JOIN procedures_hight_cost` pelo código do procedimento (sem linha na tabela = `false`). A tabela é alimentada automaticamente: todo procedimento novo que chega numa AIH (sincronização com o Oracle ou `POST /aihs`) é cadastrado com `high_cost = false` (`ON CONFLICT DO NOTHING`: linhas existentes nunca são alteradas; procedimento sem nome no MV, "Não informado", não é cadastrado). Para marcar um procedimento como alto custo use `PATCH /procedures/:id` com `{"highCost": true}` (e `POST /procedures` para cadastrar um que ainda não veio por nenhuma AIH).

Pontos de atenção ao implementar:
- `sort` nunca deve ser interpolado direto no SQL: mapeie campo → coluna por whitelist.
- As consultas de duplicidade repetem o filtro do índice parcial (`status NOT IN ('AIH duplicada','AIH cancelada')`) para usá-lo.

## Sincronização das AIHs (Oracle MV → Postgres)

O select de `src/database.js` busca as AIHs no Oracle e grava em `patients` (upsert por `prontuario`) e `aihs` (upsert por número da AIH). Requer `REPOSITORY=postgres`.

- `POST /api/aihs/sync` com `{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }` (ambos opcionais; padrão = últimos `AIH_SYNC_DAYS_BACK` dias). Resposta: `{ fetched, inserted, updated, skipped, skippedOpen }`.
- Automático: `AIH_SYNC_INTERVAL_MINUTES=N` sincroniza ao subir e a cada N minutos.
- Idempotente. O status definido pelo NIR **não é sobrescrito**; só AIH ambulatorial cancelada no MV vira "AIH cancelada".
- Mapeamentos (origem, status) em `src/services/aihSync.service.js`.

### Fonte dos dados: view do MV

A fonte passou a ser a view `DBAMV.VW_AIH_NIR_PROCEDIMENTOS`, que já consolida AIH, paciente e procedimento. A view **não tem parâmetro de data**: o período vindo do front (`from`/`to`) é aplicado no `WHERE` da consulta, com bind variables (`:data_inicio`, `:data_fim`, inclusivos), e não em JavaScript.

```sql
SELECT AIH, DATA_AIH, VERSAO, COD_PROCEDIMENTO, PROCEDIMENTO, SOLICITANTE, ESPEC_PRINCIPAL_SOLICITANTE,
       STATUS_AIH, NOME_PACIENTE, DATA_NASCIMENTO, NOME_MAE, CPF, PRONTUARIO, ATEND_AIH, MUNICIPIO_RESIDENCIA
FROM DBAMV.VW_AIH_NIR_PROCEDIMENTOS
WHERE DATA_AIH >= TO_DATE(:data_inicio, 'YYYY-MM-DD')
  AND DATA_AIH <  TO_DATE(:data_fim, 'YYYY-MM-DD') + 1
ORDER BY DATA_AIH
```

- Se `DATA_AIH` na view for `VARCHAR2` (e não `DATE`), compare com `TO_DATE(DATA_AIH, 'DD/MM/YYYY HH24:MI:SS')`.
- `VERSAO` vem da view mas **não é gravada** no Postgres (a versão V1 não é mais usada). Se a mesma AIH vier repetida, vale a primeira linha.
- **Pendente no DBA:** a view não devolve `ORIGEM_AIH`, `CD_UNIDADE` e `UNIDADE_HOSPITALAR`. Sem elas, toda AIH entra como "Ambulatorial" e sem unidade (perde-se a regra de urgência/internação). O pedido está em `docs/dba/vw_aih_nir_procedimentos.sql` e o select pronto está comentado em `src/database.js` (`sqlComOrigem`): descomente e use no lugar de `sql` quando a view for alterada.
  AIHs já gravadas como "Ambulatorial" **não** têm a origem corrigida sozinhas (a origem não é atualizada no upsert); precisam de um `UPDATE` pontual.
- O select antigo (CTEs direto nas tabelas do MV) continua no `database.js` como referência.

### Regras de entrada no NIR

| Status no MV | Entra? | Status no NIR |
|---|---|---|
| `ABERTO` | **Não** (rascunho do médico) | contado em `skippedOpen`; entra no sync seguinte ao fechamento, se ainda estiver na janela |
| `FECHADO`, `ASSINADO` | Sim | Origem Urgência/Internação: `Resolvida (urgência)`; ambulatorial: `Novo sem tratativa` |
| `CANCELADO` | Sim | Origem Urgência/Internação: `Resolvida (urgência)`; ambulatorial: `AIH cancelada` |

- O status original do MV fica em `aihs.source_status`.
- Linhas inválidas (AIH não numérica, sem prontuário, procedimento ou data inválidos) são ignoradas e contadas em `skipped`, com até 50 motivos em `meta.skippedReasons`.
- AIH `ABERTO` gravada em syncs anteriores permanece no banco até ser fechada (`SELECT id, source_status FROM aihs WHERE source_status = 'ABERTO'`).
- No upsert, **Urgência e Internação nunca mudam de status** (constraint `aihs_urgencia_chk`: essas origens são sempre `Resolvida (urgência)`). Antes, uma AIH de internação cancelada no MV tentava virar "AIH cancelada" e a transação inteira falhava com `500`.

### Agendamento automático (faixas)

Como o MV não avisa quando uma AIH é criada ou fechada, o NIR consulta a view de tempos em tempos. Com `AIH_SYNC_SCHEDULE=true` o servidor roda assim (fuso `AIH_SYNC_TZ`, padrão `America/Campo_Grande`):

| Faixa | Quando | Janela (dias, contando hoje) |
|---|---|---|
| rápida | a cada 30 min, das 07:00 às 18:00 | 2 (ontem e hoje) |
| fora | a cada 2 h, fora desse horário (20h, 22h, 0h, 2h, 4h, 6h) | 3 |
| diária | todo dia às 06:00 | 7 |
| semanal | domingo às 03:00 | 14 |

- A janela é pela **data de criação** da AIH (`DATA_AIH`). Como AIH `ABERTO` não entra, uma AIH criada ontem e fechada hoje só é pega porque a janela volta até ontem. **AIH que fica aberta por mais dias que a maior janela (14) e só depois é fechada não entra sozinha**: rode `POST /api/aihs/sync` com `from`/`to`.
- Se duas faixas caem no mesmo minuto (ex.: 06:00 = fora + diária), roda **uma vez**, com a maior janela.
- Se o sync falha ou já há outro em andamento, a faixa não é dada como feita: tenta de novo em 1 min (outro sync rodando) ou em `AIH_SYNC_RETRY_MINUTES` (erro, ex.: Oracle fora).
- O controle fica em memória: ao reiniciar a API roda uma vez para recuperar o atraso (é idempotente).
- Tudo é configurável no `.env` (veja `.env.example`). `npm run sync:schedule` simula a agenda (sem Oracle nem banco) e mostra hora, faixa e janela de cada execução.
- Código em `src/services/aihSyncScheduler.js`. Com `AIH_SYNC_SCHEDULE=false` vale o modo antigo (`AIH_SYNC_INTERVAL_MINUTES`).

### Histórico e monitoramento do sync

Cada execução (agendada, por intervalo ou manual) é gravada na tabela `aih_sync_runs` (migration `009_historico_sync_aihs.sql`: rode antes de subir esta versão). Linhas com mais de `AIH_SYNC_RUNS_RETENTION_DAYS` dias (padrão 90) são apagadas sozinhas. Se o servidor cair no meio de uma execução, ela vira `erro` ao subir. Falha ao gravar o histórico nunca impede o sync.

- `GET /api/aihs/sync/status` (qualquer perfil com `aihs.read`): `lastSuccess`, `lastRun`, `lastError`, `running`, `stale` (atrasado), `suspect` e `message` pronta para exibir. O front mostra "Dados atualizados às HH:MM" e destaca o aviso quando `stale` ou `suspect` for verdadeiro.
- `GET /api/aihs/sync/history?limit=50&status=erro` (perfil com `aihs.sync`: TI e Acesso total): execuções, da mais recente para a mais antiga.
- **Atrasado:** última sincronização com sucesso há mais de `AIH_SYNC_STALE_BUSINESS_MINUTES` (65) no horário de movimento, ou `AIH_SYNC_STALE_OFF_MINUTES` (240) fora dele. No modo `AIH_SYNC_INTERVAL_MINUTES` o limite é 2 × intervalo + 5 min; só manual: `stale = null`.
- **Suspeito:** no horário de movimento, as últimas `AIH_SYNC_SUSPECT_ZERO_RUNS` (4) sincronizações bem-sucedidas leram 0 linhas da view (view vazia ou quebrada com o sync "funcionando").

### Diagnóstico de acentos

Se nomes aparecerem como `JO?O` na listagem do banco, rode `npm run oracle:encoding -- <AIH>`. O script mostra o charset do banco, o modo do driver e os code points dos nomes, para saber se o `?` vem só da ferramenta de exportação ou se já está gravado no banco.


### Itens de agendamento (exame de imagem e ambulatório)

Opções para os formulários de agendamento do front. O MV (`ITEM_AGENDAMENTO`, só `SN_ATIVO = 'S'`) é a fonte; o front **não** consulta o Oracle: lê a tabela `scheduling_items` (migration `010_itens_agendamento.sql`) em `GET /api/scheduling-items`.

- **Popular a tabela:** `POST /api/scheduling-items/sync` (TI e Acesso total) ou, no console do container da API, `npm run sync:items` (`npm run sync:items -- --dry-run` mostra como cada linha vira item, sem gravar; `npm run sync:items:mock` usa dados fictícios).
- **Tipos:** `I` = exame de imagem, `A` = ambulatório (consulta e procedimentos ambulatoriais, ex.: escleroterapia). O select não filtra o tipo; linhas de outro tipo são ignoradas e contadas em `skipped`.
- **Idempotente.** Item que estava ativo e não veio do Oracle fica `active = false` (nada é apagado); volta a `true` se reaparecer. Se o Oracle não devolver nenhum item de tipo I/A, nada é alterado (`502 ITENS_AGENDAMENTO_VAZIO`), para um select quebrado não desativar tudo.
- **Quando rodar:** itens mudam pouco. Rode o sync depois de cadastrar/desativar um item no MV; ele não está no agendador automático das AIHs.
- `GET /api/scheduling-items?type=I&search=ultra` devolve `{ data: [{ code, name, type, typeLabel, active }], meta: { total } }`, ordenado por nome. Por padrão só ativos (`active=all` traz todos).

## Histórico de status de exames e consultas

Cada exame e cada consulta tem um histórico de status, nos moldes do histórico da AIH (`GET /aihs/:id/status-history`). Responde: **quanto tempo ficou em cada status** (pendente → agendado, agendado → concluído) e **quem fez cada lançamento**.

**Como funciona.** As tabelas `exam_status_history` e `consultation_status_history` (migration `013`) são preenchidas por **triggers** (`trg_exams_status_history`, `trg_consultations_status_history`), então a regra vale para qualquer caminho de escrita, não só para a API. Uma linha é gravada:

| Evento | `previous_status` | `status` | `changed_at` |
|---|---|---|---|
| Lançamento (criação do item) | `NULL` | status inicial (normalmente `Pendente`) | momento da criação |
| Mudança de status | status anterior | novo status | momento da mudança |
| Remoção do item | status anterior | `Removido` | momento da remoção |

- **Quem fez.** A API informa o usuário logado ao banco em cada escrita (`queryAsActor`, que define as variáveis de sessão `app.user_id` e `app.user_name` só dentro da transação). O trigger as lê e grava em `changed_by_id` / `changed_by_name`. Quem **lançou** o item é o responsável da primeira linha; quem **agendou** e quem **concluiu** são os das linhas seguintes (ex.: o call center agenda, o NIR conclui). Sem usuário (SQL manual, itens anteriores à migration) fica `NULL`.
- **Só mudança de status gera linha.** Editar `notes`, reagendar (`scheduledAt`) ou renomear não gera. Item criado já como `Agendado` tem uma única linha (não passou por `Pendente`).
- **O histórico não some com o item.** Não há FK para `exams`/`consultations`; ao apagar, o trigger grava a linha `Removido`, que fecha o tempo da última passagem (sem ela um item apagado pareceria pendente para sempre). `Removido` **não** é um status do item (não entra em `EXAM_STATUS`/`CONSULTATION_STATUS`): só existe no histórico, e a constante é `STATUS_HISTORY_REMOVED`.
- **Itens anteriores à migration** entram com o status atual e sem responsável. O tempo anterior não é recuperável: `changed_at` é `created_at` se o item ainda está `Pendente` e `updated_at` nos demais (aproximação: a última alteração pode ter sido só uma observação).

**Rotas.** `GET /exams/:id/status-history` e `GET /consultations/:id/status-history` (permissões `exams.read` / `consultations.read`: todos os perfis). Resposta (`periods` em ordem cronológica; a passagem atual tem `leftAt: null` e a duração vai até agora):

```json
{ "data": {
  "examId": 18, "aihId": "35260000008", "currentStatus": "Concluído",
  "periods": [
    { "status": "Pendente",  "previousStatus": null,       "enteredAt": "2026-12-01T13:00:00.000Z", "leftAt": "2026-12-03T15:30:00.000Z", "durationSeconds": 181800, "changedBy": { "id": "4", "name": "Ana (NIR)" } },
    { "status": "Agendado",  "previousStatus": "Pendente", "enteredAt": "2026-12-03T15:30:00.000Z", "leftAt": "2026-12-10T17:00:00.000Z", "durationSeconds": 610200, "changedBy": { "id": "3", "name": "Bia (Call center)" } },
    { "status": "Concluído", "previousStatus": "Agendado", "enteredAt": "2026-12-10T17:00:00.000Z", "leftAt": null,                       "durationSeconds": 1200,   "changedBy": { "id": "4", "name": "Ana (NIR)" } }
  ],
  "totalsByStatus": [
    { "status": "Pendente", "visits": 1, "totalSeconds": 181800 },
    { "status": "Agendado", "visits": 1, "totalSeconds": 610200 },
    { "status": "Concluído", "visits": 1, "totalSeconds": 1200 }
  ],
  "removedAt": null, "removedBy": null
} }
```

- **Pendente → agendado** = tempo em `Pendente`; **agendado → concluído** = tempo em `Agendado`. Se o item voltar a um status (reaberto para `Pendente`), `periods` traz cada passagem e `totalsByStatus` soma por status (`visits` = quantas vezes passou por ele).
- **Item removido:** a rota continua respondendo (`currentStatus: "Removido"`, `removedAt`, `removedBy`); `Removido` não aparece em `periods`, só fecha a duração da última passagem. `GET /exams/:id` do mesmo item responde `404`. `404` no histórico só se o id nunca existiu.
- Em memória (`REPOSITORY=memory`) o comportamento é o mesmo; o histórico some ao reiniciar.

**Relatórios direto no banco.** Exemplos (para consultas, troque `exam_` por `consultation_` e `exam_id` por `consultation_id`; o status final é `Concluída`):

```sql
-- Tempo médio em cada status (só passagens já encerradas): em 'Pendente' = pendente -> agendado; em 'Agendado' = agendado -> concluído
WITH p AS (
  SELECT exam_id, status, changed_at,
         LEAD(changed_at) OVER (PARTITION BY exam_id ORDER BY changed_at, id) AS left_at
    FROM exam_status_history
)
SELECT status, count(*) AS passagens, avg(left_at - changed_at) AS tempo_medio
  FROM p
 WHERE left_at IS NOT NULL AND status <> 'Removido'
 GROUP BY status;

-- Quem agendou e quem concluiu, e quantos
SELECT status, coalesce(changed_by_name, '(sem responsável)') AS quem, count(*) AS total
  FROM exam_status_history
 WHERE status IN ('Agendado', 'Concluído')
 GROUP BY status, quem
 ORDER BY status, total DESC;

-- Exames pendentes há mais tempo (o último status é 'Pendente'; removidos ficam de fora)
SELECT exam_id, aih_id, now() - changed_at AS pendente_ha
  FROM (
    SELECT DISTINCT ON (exam_id) exam_id, aih_id, status, changed_at
      FROM exam_status_history
     ORDER BY exam_id, changed_at DESC, id DESC
  ) ult
 WHERE status = 'Pendente'
 ORDER BY pendente_ha DESC;
```

**Para quem mexe no código.** `examRepository` e `consultationRepository` passaram a receber o usuário (`create(data, actor)`, `update(id, patch, actor)`, `remove(id, actor)`) e a expor `findStatusHistory`; o service repassa `req.user`. O cálculo de passagens e totais está em `src/utils/statusHistory.js`. O repositório em memória imita o trigger (`logStatus`). Se mudar o formato do histórico, mude juntos: migration, `db/schema.sql`, os dois repositórios, `types.js`, `docs/openapi.yaml` e este README.

## Estrutura

```
src/
  server.js  app.js  config/env.js
  constants/      enums, limites de tentativas, regras, paginação
  routes/         um arquivo por recurso + index.js
  controllers/    só HTTP
  services/       regras de negócio
  repositories/   index.js (REPOSITORY=memory|postgres) · contracts.js · memory/ · postgres/
  schemas/        Zod (body, params, query)
  middlewares/    errorHandler, validate, notFound, auth (JWT + permissões)
  utils/          AppError, asyncHandler, paginação, texto, response, statusHistory (tempo por status nos históricos)
db/               schema.sql, seed.sql, migrations/
scripts/          smoke-test, create-admin (primeiro TI), sync-mock, seed, check-encoding (acentos do Oracle), sync-schedule (simula a agenda do sync)
```

## Formato das respostas

- Sucesso: `{ "data": ..., "meta": ... }` (`meta` opcional). `DELETE` responde `204` sem corpo.
- Erro: `{ "error": { "code", "message", "details?" } }`.
- Validação (Zod): `422 VALIDATION_ERROR` com `details: [{ in, path, message }]`. JSON malformado: `400 INVALID_JSON`.
- Paginação: `page=1`, `pageSize=20`, máximo 100 (valores maiores são limitados a 100). `meta: { page, pageSize, total, totalPages }`.

## Rotas (prefixo `/api/`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Saúde da API |
| GET | `/dashboard/aih-status` | Contagens por etapa: `novas`, `emTratativaPitStop`, `emTratativaNir`, `emTratativas`, `prontasEnvio`, `enviadasAguardandoRegulacao`, `aguardandoAgendamento`, `agendadas`, `cirurgiasExecutadas`, `cirurgiasCanceladas`, `reguladasCore` |
| GET | `/dashboard/pending-exams` | Exames pendentes por categoria (só de AIHs ambulatoriais abertas) |
| GET | `/dashboard/pending-consultations` | Consultas pendentes por especialidade (só de AIHs ambulatoriais abertas): `total` e `porEspecialidade: [{ especialidade, total }]` |
| GET | `/patients` | Lista (`search` por nome/CPF, `page`, `pageSize`) |
| GET | `/patients/:id` | Cabeçalho do paciente |
| GET | `/patients/:id/summary` | Exames e consultas por situação (junta as AIHs do paciente; cada item traz `aihId`) |
| GET | `/patients/:id/aihs` | AIHs do paciente |
| GET | `/aihs` | Lista (`search`, `status`, `procedure`, `specialty`, `highCost`, `origin`, `createdFrom`, `createdTo`, `page`, `pageSize`, `sort`) |
| GET | `/aihs/:id` | Cabeçalho completo da AIH |
| POST | `/aihs` | Cria AIH (`meta.possibleDuplicate`) |
| POST | `/aihs/sync` | Sincroniza AIHs do Oracle (MV) → PostgreSQL |
| GET | `/aihs/sync/status` | Situação do sync: última vez, atrasado, suspeito |
| GET | `/aihs/sync/history` | Histórico das sincronizações (TI e Acesso total) |
| GET | `/aihs/:id/status-history` | Histórico de status da AIH: passagens (entrada, saída, duração, responsável) e total por status |
| PATCH | `/aihs/:id/status` | Altera status (`{ "status": "..." }`) |
| POST | `/aihs/:id/duplicate` | Marca como duplicada e fecha (irreversível) |
| GET | `/aihs/:id/checklist` | Checklist (pit-stop) da AIH (`404` se ainda não preenchido). Traz `pendingReturn`: a devolução aberta feita pelo NIR ou `null` |
| PUT | `/aihs/:id/checklist` | Cria ou substitui o checklist (um por AIH). Tudo OK leva a AIH "Novo sem tratativa" a "Em tratativa pelo NIR" (`meta.aihStatusAlterado`); com os quatro itens `true`, encerra a devolução aberta, se houver |
| POST | `/aihs/:id/checklist/return` | **NIR devolve o checklist ao PIT STOP** (`checklist.return`): `{ "reason": "...", "items": [{ "item": "opme", "note": "Falta cotação" }] }`. `201` com a devolução e `meta.aihStatusAlterado` (NIR → PIT STOP). Ver regra 13 |
| GET | `/aihs/:id/checklist/returns` | Histórico de devoluções do checklist, da mais recente para a mais antiga (`{ data, meta: { total } }`) |
| GET | `/aihs/:aihId/exams` | Lista os exames da AIH (`category`, `status`) |
| POST | `/aihs/:aihId/exams` | Cria exame na AIH |
| GET | `/exams/:id` | Obtém um exame |
| PATCH | `/exams/:id` | Atualiza exame (pode promover AIH a "Pronto para envio") |
| DELETE | `/exams/:id` | Remove exame (`200` com `meta.aihsPromovidas`; pode promover a AIH) |
| GET | `/exams/:id/status-history` | Histórico de status do exame: passagens (entrada, saída, duração, responsável; a primeira é o lançamento) e total por status. Funciona também para exame removido |
| GET | `/aihs/:aihId/consultations` | Lista as consultas da AIH |
| POST | `/aihs/:aihId/consultations` | Cria consulta na AIH |
| GET | `/consultations/:id` | Obtém uma consulta |
| PATCH | `/consultations/:id` | Atualiza consulta (pode promover AIH) |
| DELETE | `/consultations/:id` | Remove consulta (`200` com `meta.aihsPromovidas`; pode promover a AIH) |
| GET | `/aihs/:aihId/surgeries` | Lista as cirurgias da AIH (inclui remarcadas e canceladas: é o histórico de datas) |
| POST | `/aihs/:aihId/surgeries` | Registra a cirurgia (`Pendente` ou já `Agendada`); AIH precisa estar `Aguardando agendamento`/`Agendada`; uma ativa por AIH |
| GET | `/surgeries/:id` | Obtém uma cirurgia |
| PATCH | `/surgeries/:id` | Agenda, conclui, cancela ou corrige (`Pendente → Agendada/Cancelada`, `Agendada → Realizada/Cancelada`) |
| GET | `/surgeries/:id/status-history` | Histórico de status da cirurgia e tempo em cada status (mesmo formato de exames e consultas) |
| POST | `/surgeries/:id/reschedule` | Remarca: a atual vira `Remarcada` e nasce uma nova `Agendada` com `rescheduledFromId` |
| GET | `/consultations/:id/status-history` | Histórico de status da consulta (mesmo formato do exame). Funciona também para consulta removida |
| GET | `/aihs/:aihId/contacts` | Tentativas de contato da AIH |
| POST | `/aihs/:aihId/contacts` | Registra tentativa (valida o limite da AIH; grava o responsável = usuário logado) |
| GET | `/aihs/:aihId/contacts/limits` | Tentativas usadas e limite por motivo, na AIH |
| GET | `/contacts/:id` | Obtém uma tentativa |
| PATCH | `/contacts/:id` | Corrige `outcome`/`notes` (motivo e AIH são imutáveis) |
| DELETE | `/contacts/:id` | Remove tentativa (libera uma do limite) |
| GET | `/lookups` | Status, origens, especialidades, procedimentos (da tabela `procedures_hight_cost`), categorias |
| GET | `/procedures` | Procedimentos SIGTAP (`highCost=true|false`, `search` por nome ou código); permissão `procedures.read` (todos os perfis) |
| POST | `/procedures` | Cadastra procedimento que ainda não veio por nenhuma AIH (`procedureCode`, `procedure`, `highCost` opcional); `409` se o código já existe; `procedures.write` (TI e Acesso total) |
| PATCH | `/procedures/:id` | Edita nome e/ou `highCost` (o código não muda); `procedures.write` |
| GET | `/scheduling-items` | Itens de agendamento do MV para o front (`type=I` imagem, `type=A` ambulatório, `active`, `search`); lê só do Postgres |
| POST | `/scheduling-items/sync` | Busca os itens no Oracle (MV) e grava em `scheduling_items` (TI e Acesso total) |

`sort` em `/aihs`: `campo` ou `campo:asc|desc`; campos: `createdAt` (padrão `createdAt:desc`), `id`, `patient`, `procedure`, `procedureCode`, `specialty`, `highCost`, `status`, `origin`. `createdFrom`/`createdTo` aceitam `YYYY-MM-DD` (dia inteiro, em UTC) ou data e hora ISO.

## Exemplos (curl)

```bash
B=http://localhost:3000/api/

curl $B/dashboard/aih-status
curl $B/dashboard/pending-exams
curl $B/dashboard/pending-consultations
curl "$B/patients?search=maria"
curl $B/patients/1/summary

# AIHs: busca, filtro, ordenação e paginação (possibleDuplicate vem em cada item)
curl "$B/aihs?search=colecistectomia&status=Novo%20sem%20tratativa&sort=createdAt:desc&page=1&pageSize=10"

# Criar AIH (procedure sai de procedures_hight_cost se omitido e o código já estiver cadastrado; highCost vem de procedures_hight_cost; createdAt é do servidor)
curl -X POST $B/aihs -H 'content-type: application/json' -d '{
  "id": "35260000020", "patientId": 5, "procedureCode": "04.09.06.013-2",
  "specialty": "Ginecologia", "doctor": "Dra. Teste",
  "requestedAt": "2026-11-30T10:00:00Z", "origin": "Ambulatorial"
}'

curl -X PATCH $B/aihs/35260000001/status -H 'content-type: application/json' -d '{"status":"Enviado aguardando regulação"}'
curl -X POST  $B/aihs/35260000007/duplicate

# Exames e consultas (pertencem à AIH)
curl -X POST $B/aihs/35260000001/exams -H 'content-type: application/json' -d '{"name":"Raio-X de tórax","category":"Imagem"}'
curl -X PATCH $B/exams/3 -H 'content-type: application/json' -d '{"status":"Concluído"}'
curl -X POST $B/aihs/35260000001/consultations -H 'content-type: application/json' -d '{"specialty":"Cardiologia"}'

# Histórico de status: quanto tempo em cada status e quem lançou/agendou/concluiu
curl $B/exams/3/status-history -H "authorization: Bearer $TOKEN"
curl $B/consultations/2/status-history -H "authorization: Bearer $TOKEN"

# Checklist (pit-stop) da AIH
curl -X PUT $B/aihs/35260000002/checklist -H 'content-type: application/json' \
  -d '{"requiredField":true,"field22":true,"opme":false,"personalDocument":true}'

# Call center
curl $B/aihs/35260000009/contacts/limits
curl -X POST $B/aihs/35260000001/contacts -H 'content-type: application/json' -H "authorization: Bearer $TOKEN" \
  -d '{"reason":"Exames","outcome":"Não atendeu","notes":"Sem resposta"}'

curl $B/lookups
```

## Regras de negócio (nos services)

1. **Urgência é somente leitura.** AIH com `origin = "Urgência"` nasce `"Resolvida (urgência)"`. `PATCH status`, `duplicate` e criação/edição/remoção de exames, consultas e contatos ligados a ela retornam `409 AIH_URGENCIA_SOMENTE_LEITURA`.
2. **Duplicidade.** `POST /aihs/:id/duplicate` → `"AIH duplicada"` (irreversível; não vale para urgência nem cancelada). Ao criar AIH, se já existir AIH aberta do mesmo paciente com o mesmo `procedureCode`, cria normalmente e devolve `meta.possibleDuplicate = true`. "Aberta" = ambulatorial e fora de duplicada/cancelada.
3. **Transição automática.** Exames e consultas pertencem à **AIH**. A AIH ambulatorial "Em tratativa pelo NIR" vai para "Pronto para envio" quando, após um `PATCH` **ou `DELETE`** em exame ou consulta dela, ela tem **ao menos um item (exame ou consulta) e todos concluídos (nenhum pendente nem agendado)**. AIH sem nenhum exame e sem nenhuma consulta **não** é promovida: o pit stop confirma os documentos, a AIH entra em tratativa vazia e o NIR lança os itens em seguida. **Sentido inverso:** AIH em "Pronto para envio" que ganha exame/consulta pendente (`POST`) ou tem um item reaberto (`PATCH` → `Pendente`) volta para "Em tratativa pelo NIR" (item já concluído não rebaixa; só "Pronto para envio" é rebaixada). A resposta traz `meta.aihStatusAlterado` (qualquer sentido) e `meta.aihsPromovidas` (só promoções) (por isso o `DELETE` de exame/consulta devolve `200` com corpo, e não `204`). A regra roda no back para valer igual em qualquer tela e não depender do front.
4. **Limites de contato, por AIH e motivo** (em `src/constants/contactLimits.js`): Exames 5, Consulta 5, Cirurgia 3. Contatos pertencem à AIH (`/aihs/:aihId/contacts`); duas AIHs do mesmo paciente têm limites independentes. Ao atingir, `409 LIMITE_TENTATIVAS` com `details.canCancelAih = true`. Nada é cancelado automaticamente. A contagem e a gravação são atômicas (transação + `pg_advisory_xact_lock` por AIH; AIHs diferentes não se bloqueiam): requisições simultâneas não passam do limite.
5. **"Resolvida (urgência)"** só vale para urgência (`422 STATUS_INVALIDO_PARA_ORIGEM` em ambulatorial; também há CHECK no banco).
6. `createdAt` da AIH e do contato são gerados pelo servidor.
7. **Exames, consultas e contatos são da AIH**, não do paciente (`GET /patients/:id/summary` reúne os itens das AIHs do paciente).
8. **Checklist (pit-stop).** Um por AIH. Ao marcar **ao menos um** item, a AIH ambulatorial "Novo sem tratativa" vai para "Em tratativa pelo PIT STOP"; com os **quatro** `true`, vai para "Em tratativa pelo NIR" (sem exames e consultas; um primeiro `PUT` já completo passa pelas duas etapas). O checklist nunca leva a "Pronto para envio" e desmarcar itens depois não rebaixa o status.
9. **Data de agendamento.** Exames têm `scheduledAt` com **data e hora** (ISO 8601, devolvido em UTC) e consultas só data (`YYYY-MM-DD`): opcional ao criar, obrigatória para qualquer status diferente de "Pendente" (`422 AGENDAMENTO_OBRIGATORIO`; também há CHECK no banco). O exame não tem mais vencimento (`dueDate` removido; migração `003_agendamento_exames_consultas.sql`). A observação (`notes`) se altera com `PATCH /exams/:id` e `PATCH /consultations/:id`.
10. **Fluxo de status da AIH ambulatorial.** Automáticas: Novo sem tratativa → Em tratativa pelo PIT STOP (ao marcar ao menos um item do checklist) → Em tratativa pelo NIR (quatro itens) → Pronto para envio (todos os exames e consultas concluídos; volta a NIR se entrar item não concluído). Manuais, via `PATCH /aihs/:id/status`: Pronto para envio → Enviado aguardando regulação → Aguardando agendamento → Agendada → Cirurgia executada **ou** Cirurgia cancelada (`AIH cancelada` também vale até Aguardando agendamento). Outra combinação: `409 TRANSICAO_STATUS_INVALIDA` com `details.allowed`. O `GET /aihs/:id` traz `allowedNextStatuses` (conforme o perfil de quem consulta). **Auditoria:** quem tem `aihs.audit` (perfil Auditor) também pode ir de "Novo sem tratativa" direto para "Cirurgia executada" (ver seção Auth). Os estados finais (Cirurgia executada/cancelada, AIH cancelada/duplicada) não contam como AIH "aberta" na duplicidade e no dashboard.
11. Paginação padrão `page=1`, `pageSize=20`, máximo 100.
12. **Histórico de status de exames e consultas.** Todo lançamento, mudança de **status** e remoção de exame ou consulta é registrado com data e hora e com o **usuário logado** (trigger no Postgres, mesmo mecanismo do histórico da AIH). Dá para saber quanto tempo o item ficou em cada status, quem lançou, quem agendou e quem concluiu. Detalhes na seção "Histórico de status de exames e consultas".
13. **Devolução do checklist ao PIT STOP** (`POST /aihs/:id/checklist/return`, permissão `checklist.return`; migration `017_devolucao_checklist.sql`). O NIR devolve itens que o PIT STOP marcou como verificados, mas estão incorretos (`requiredField`, `field22`, `opme`, `personalDocument`), com motivo geral (`reason`, máx. 500, opcional) e observação por item (`note`, máx. 255, opcional). Só vale para AIH ambulatorial em "Em tratativa pelo NIR" (`CHECKLIST_RETURN_ALLOWED_AIH_STATUSES` em `src/constants/rules.js`). Regras, nesta ordem: urgência/internação `409 AIH_URGENCIA_SOMENTE_LEITURA`; checklist inexistente `404`; já existe devolução aberta `409 DEVOLUCAO_ABERTA_EXISTENTE` (só uma aberta por AIH, garantido por índice único parcial); status fora da lista `409 AIH_STATUS_NAO_PERMITE_DEVOLUCAO` (`details: { status, allowed }`); item que não está `true` `422 ITEM_NAO_MARCADO_PELO_PITSTOP` (itens inválidos em `details`); `items` vazio, duplicado ou com item desconhecido `422 VALIDATION_ERROR`. **Atômica:** numa transação (Postgres: `SELECT ... FOR UPDATE` na AIH e no checklist, com `app.user_id`/`app.user_name` definidos) registra a devolução e os itens, desmarca (`false`) os itens devolvidos, move a AIH para "Em tratativa pelo PIT STOP" e grava o responsável no histórico de status. O responsável (`returnedBy`) vem sempre do usuário logado, nunca do corpo (campo extra no corpo: `422`). A devolução é **encerrada automaticamente** (`resolvedAt` preenchido) quando o PIT STOP reenvia os quatro itens como `true` em `PUT /aihs/:id/checklist`, na mesma operação do upsert; com algum item ainda `false` ela continua aberta e a AIH continua no PIT STOP. Cada rodada é permanente: o histórico (`GET /aihs/:id/checklist/returns`) guarda quem devolveu, quando, o motivo e os itens, e uma nova devolução nunca sobrescreve a anterior. A volta NIR → PIT STOP existe **só** por este endpoint: não entra em `MANUAL_STATUS_TRANSITIONS`, `PATCH /aihs/:id/status` não a aceita e o PIT STOP não ganha permissão nova.

### Interpretações que vale confirmar

- **Limite de contatos** conta todas as tentativas da **AIH** por motivo (não só "Não compareceu" na cirurgia). Na migração 002, os contatos antigos sem AIH são ligados à AIH ambulatorial aberta mais recente do paciente.
- **Urgência não conta como AIH "aberta"** na detecção de duplicidade nem no dashboard de exames.
- **Procedimentos SIGTAP**: não há lista fixa no código. A tabela `procedures_hight_cost` é alimentada pelas AIHs (sync Oracle e `POST /aihs`) e por `POST /procedures`. Os nomes dos modos memory e `db/seed.sql` são só dados de exemplo para desenvolvimento.
- **Regra 3:** olha só a AIH do item alterado e exige ao menos um item, exame **ou** consulta (antes exigia "ao menos um exame" do paciente). Uma AIH que só tem consulta pode ser promovida; uma AIH vazia, não.
- **"Concluído" na regra 3** agora exige tudo concluído: "Agendado" também bloqueia a promoção (`READINESS_BLOCKING_STATUSES` em `src/constants/rules.js`). Item novo não concluído numa AIH em "Pronto para envio" a devolve para "Em tratativa pelo NIR".
- **Antigos "Enviado ao CORE" e "Aguardando regulação"** viraram "Enviado aguardando regulação" na migração 004. `reguladasCore` do dashboard = Enviado aguardando regulação + Aguardando agendamento.

## Auth (login, perfis e permissões)

**Login:** `POST /api/auth/login` com `{ "username", "password" }` devolve um JWT (`HS256`). Todas as rotas, exceto `GET /health` e o login, exigem `Authorization: Bearer <token>`.

```bash
TOKEN=$(curl -s $B/auth/login -H 'content-type: application/json' -d '{"username":"admin","password":"..."}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.token')
curl $B/aihs -H "authorization: Bearer $TOKEN"
```

**Primeiro uso (Postgres):**

1. Rode a migration `db/migrations/005_auth_perfis_usuarios.sql` (banco novo: já vem no `schema.sql`).
2. Defina `JWT_SECRET` no `.env` (**obrigatório em produção**, mín. 32 caracteres: `openssl rand -hex 48`).
3. Crie o primeiro TI: `npm run user:create-ti -- --username admin --name "Administrador TI"` (sem `NIR_ADMIN_PASSWORD`, gera e mostra uma senha provisória; a troca é exigida no primeiro login).
4. O TI cria os demais usuários em `POST /api/users` e eles trocam a senha provisória em `POST /api/auth/change-password`.

Em `REPOSITORY=memory` (só desenvolvimento/teste) existem os usuários `ti`, `total`, `pitstop`, `callcenter`, `nir` e `auditor`, todos com a senha `Senha@123`. Em produção a memória não cria usuários.

**Perfis** (todos consultam tudo; abaixo, quem altera):

| Perfil | level | Pode alterar |
|---|---|---|
| TI | 100 | tudo, inclusive usuários e permissões (`roles.manage`) |
| Acesso total | 90 | tudo, exceto `roles.manage` e usuários de TI |
| PIT STOP | 10 | checklist |
| Call center | 10 | contatos e **agendamento de exames** (`exams.schedule`) |
| NIR | 10 | exames, consultas, cadastro de AIH, status manual da AIH, marcar duplicada e **devolver o checklist ao PIT STOP** (`checklist.return`) |
| Auditor | 10 | só a **baixa direta** da AIH: "Novo sem tratativa" → "Cirurgia executada" (`aihs.audit`); consulta o resto |

`POST /aihs/sync` fica só com TI e Acesso total. A matriz está na migration (fonte da verdade no Postgres) e espelhada em `src/constants/permissions.js` (repositório em memória): se mudar uma, mude a outra. TI altera as permissões de um perfil em `PUT /api/roles/:id/permissions` (o perfil TI é imutável).

**Regras:**

- **Auditor** (`aihs.audit`, migration `016_perfil_auditor.sql`; banco novo: já vem no `schema.sql`). Revisa as AIHs dos hospitais e, em `PATCH /aihs/:id/status`, só pode pedir `Cirurgia executada` quando a AIH ambulatorial está em `Novo sem tratativa` (sem passar por PIT STOP, NIR e regulação). Não tem `aihs.status`: não cancela, não envia, não marca duplicada, não cadastra nem edita exames/consultas. Qualquer outra transição responde `409 TRANSICAO_STATUS_INVALIDA` (`details.allowed` mostra o que vale para o usuário). AIH de urgência/internação continua somente leitura. Quem mudou o status fica em `GET /aihs/:id/status-history` (`changedBy`). TI e Acesso total também têm `aihs.audit`; para tirar de um deles ou dar a outro perfil, TI usa `PUT /roles/:id/permissions`. As duas permissões são independentes: `aihs.status` dá as transições manuais do fluxo e `aihs.audit` dá só esta baixa direta.
- **Devolução do checklist** (`checklist.return`, migration `017_devolucao_checklist.sql`; banco novo: já vem no `schema.sql`). Concedida a NIR, Acesso total e TI; o PIT STOP, o Call center e o Auditor recebem `403`. Todos os perfis consultam o histórico (`checklist.read`). Detalhes na regra 13.
- **Hierarquia.** Um usuário só vê, cria, edita, inativa e redefine a senha de usuários de perfil com `level` menor ou igual ao seu (`403 HIERARQUIA_INSUFICIENTE`). Acesso total nunca mexe em TI.
- **Inativar, não apagar.** `PATCH /users/:id { "active": false }`. Vale na hora: o usuário é lido do banco a cada requisição, e o mesmo vale para mudanças de perfil e de permissões.
- **Último TI.** Não dá para inativar nem rebaixar o último TI ativo (`409 ULTIMO_TI_ATIVO`; a checagem é atômica no banco).
- **Call center agenda o exame** (`exams.schedule`, sem `exams.write`): em `PATCH /exams/:id` só pode informar/alterar `scheduledAt` e passar o exame para "Agendado" (a data continua obrigatória). Não altera nome, categoria, observações, não remove a data, não volta para "Pendente", não conclui e não mexe em exame concluído. A regra está no service (`assertScheduleOnly`), não só na rota.
- **Senha:** bcrypt (`BCRYPT_COST`, padrão 10), de 8 a 72 bytes. Senha provisória (criação e redefinição) obriga a troca antes de qualquer outra rota. Trocar ou redefinir a senha invalida os tokens antigos.
- **Login:** mensagem igual para usuário inexistente e senha errada; 5 falhas em 15 min (mesmo login e IP) bloqueiam com `429`. O limitador é em memória (uma instância); com várias instâncias, troque por Redis/tabela.
- **Responsável do contato** (`operator`) é o usuário do token. Os cabeçalhos `X-User-Id`/`X-User-Name` deixaram de existir. O mesmo vale para o responsável nos históricos de status de AIH, exames e consultas (`changedBy`): é sempre o usuário do token.
- Falta (fora do escopo): refresh token / logout com revogação por token, recuperação de senha por e-mail e log de auditoria de gestão de usuários.
