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
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/003_agendamento_exames_consultas.sql` (remove `due_date`, cria `scheduled_at` e a regra de agendamento) e depois `.../004_status_aih_fluxo_e_agendamento_exame.sql` (novos status da AIH, renomeia os antigos e passa o agendamento do exame para data e hora) e depois `.../005_auth_perfis_usuarios.sql` (perfis, permissões e usuários; depois rode `npm run user:create-ti` para criar o primeiro TI).
A migração liga os exames/consultas antigos à AIH ambulatorial aberta mais recente do paciente (avisa em `NOTICE` quem tem mais de uma AIH aberta, para conferência) e desfaz tudo se sobrar item sem AIH. A 002 faz o mesmo com os contatos (`aih_id` vira `NOT NULL` e `patient_id` sai da tabela). `GET /aihs?highCost=true|false` filtra por alto custo; o campo vem de `LEFT JOIN procedures_hight_cost` pelo código do procedimento (sem linha na tabela = `false`).

Pontos de atenção ao implementar:
- `sort` nunca deve ser interpolado direto no SQL: mapeie campo → coluna por whitelist.
- As consultas de duplicidade repetem o filtro do índice parcial (`status NOT IN ('AIH duplicada','AIH cancelada')`) para usá-lo.

## Sincronização das AIHs (Oracle MV → Postgres)

O select de `src/database.js` busca as AIHs no Oracle e grava em `patients` (upsert por `prontuario`) e `aihs` (upsert por número da AIH). Requer `REPOSITORY=postgres`.

- `POST /api/aihs/sync` com `{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }` (ambos opcionais; padrão = últimos `AIH_SYNC_DAYS_BACK` dias). Resposta: `{ fetched, inserted, updated, skipped }`.
- Automático: `AIH_SYNC_INTERVAL_MINUTES=N` sincroniza ao subir e a cada N minutos.
- Idempotente. O status definido pelo NIR **não é sobrescrito**; só AIH cancelada no MV vira "AIH cancelada".
- Mapeamentos (origem, status) em `src/services/aihSync.service.js`.

## Estrutura

```
src/
  server.js  app.js  config/env.js
  constants/      enums, limites de tentativas, regras, procedimentos SIGTAP, paginação
  routes/         um arquivo por recurso + index.js
  controllers/    só HTTP
  services/       regras de negócio
  repositories/   index.js (REPOSITORY=memory|postgres) · contracts.js · memory/ · postgres/
  schemas/        Zod (body, params, query)
  middlewares/    errorHandler, validate, notFound, auth (JWT + permissões)
  utils/          AppError, asyncHandler, paginação, texto, response
db/               schema.sql, seed.sql, migrations/
scripts/          smoke-test, create-admin (primeiro TI), sync-mock, seed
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
| GET | `/patients` | Lista (`search` por nome/CPF, `page`, `pageSize`) |
| GET | `/patients/:id` | Cabeçalho do paciente |
| GET | `/patients/:id/summary` | Exames e consultas por situação (junta as AIHs do paciente; cada item traz `aihId`) |
| GET | `/patients/:id/aihs` | AIHs do paciente |
| GET | `/aihs` | Lista (`search`, `status`, `procedure`, `specialty`, `highCost`, `origin`, `createdFrom`, `createdTo`, `page`, `pageSize`, `sort`) |
| GET | `/aihs/:id` | Cabeçalho completo da AIH |
| POST | `/aihs` | Cria AIH (`meta.possibleDuplicate`) |
| POST | `/aihs/sync` | Sincroniza AIHs do Oracle (MV) → PostgreSQL |
| PATCH | `/aihs/:id/status` | Altera status (`{ "status": "..." }`) |
| POST | `/aihs/:id/duplicate` | Marca como duplicada e fecha (irreversível) |
| GET | `/aihs/:id/checklist` | Checklist (pit-stop) da AIH (`404` se ainda não preenchido) |
| PUT | `/aihs/:id/checklist` | Cria ou substitui o checklist (um por AIH). Tudo OK leva a AIH "Novo sem tratativa" a "Em tratativa pelo NIR" (`meta.aihStatusAlterado`) |
| GET | `/aihs/:aihId/exams` | Lista os exames da AIH (`category`, `status`) |
| POST | `/aihs/:aihId/exams` | Cria exame na AIH |
| GET | `/exams/:id` | Obtém um exame |
| PATCH | `/exams/:id` | Atualiza exame (pode promover AIH a "Pronto para envio") |
| DELETE | `/exams/:id` | Remove exame (`200` com `meta.aihsPromovidas`; pode promover a AIH) |
| GET | `/aihs/:aihId/consultations` | Lista as consultas da AIH |
| POST | `/aihs/:aihId/consultations` | Cria consulta na AIH |
| GET | `/consultations/:id` | Obtém uma consulta |
| PATCH | `/consultations/:id` | Atualiza consulta (pode promover AIH) |
| DELETE | `/consultations/:id` | Remove consulta (`200` com `meta.aihsPromovidas`; pode promover a AIH) |
| GET | `/aihs/:aihId/contacts` | Tentativas de contato da AIH |
| POST | `/aihs/:aihId/contacts` | Registra tentativa (valida o limite da AIH; grava o responsável = usuário logado) |
| GET | `/aihs/:aihId/contacts/limits` | Tentativas usadas e limite por motivo, na AIH |
| GET | `/contacts/:id` | Obtém uma tentativa |
| PATCH | `/contacts/:id` | Corrige `outcome`/`notes` (motivo e AIH são imutáveis) |
| DELETE | `/contacts/:id` | Remove tentativa (libera uma do limite) |
| GET | `/lookups` | Status, custos, origens, especialidades, procedimentos SIGTAP, categorias |

`sort` em `/aihs`: `campo` ou `campo:asc|desc`; campos: `createdAt` (padrão `createdAt:desc`), `id`, `patient`, `procedure`, `procedureCode`, `specialty`, `highCost`, `status`, `origin`. `createdFrom`/`createdTo` aceitam `YYYY-MM-DD` (dia inteiro, em UTC) ou data e hora ISO.

## Exemplos (curl)

```bash
B=http://localhost:3000/api/

curl $B/dashboard/aih-status
curl $B/dashboard/pending-exams
curl "$B/patients?search=maria"
curl $B/patients/1/summary

# AIHs: busca, filtro, ordenação e paginação (possibleDuplicate vem em cada item)
curl "$B/aihs?search=colecistectomia&status=Novo%20sem%20tratativa&sort=createdAt:desc&page=1&pageSize=10"

# Criar AIH (procedure sai da lista SIGTAP se omitido; highCost vem de procedures_hight_cost; createdAt é do servidor)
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

# Checklist (pit-stop) da AIH
curl -X PUT $B/aihs/35260000002/checklist -H 'content-type: application/json' \
  -d '{"requiredField":true,"field22":true,"opme":false,"opmeObs":"Sem OPME","personalDocument":true}'

# Call center
curl $B/aihs/35260000009/contacts/limits
curl -X POST $B/aihs/35260000001/contacts -H 'content-type: application/json' -H "authorization: Bearer $TOKEN" \
  -d '{"reason":"Exames","outcome":"Não atendeu","notes":"Sem resposta"}'

curl $B/lookups
```

## Regras de negócio (nos services)

1. **Urgência é somente leitura.** AIH com `origin = "Urgência"` nasce `"Resolvida (urgência)"`. `PATCH status`, `duplicate` e criação/edição/remoção de exames, consultas e contatos ligados a ela retornam `409 AIH_URGENCIA_SOMENTE_LEITURA`.
2. **Duplicidade.** `POST /aihs/:id/duplicate` → `"AIH duplicada"` (irreversível; não vale para urgência nem cancelada). Ao criar AIH, se já existir AIH aberta do mesmo paciente com o mesmo `procedureCode`, cria normalmente e devolve `meta.possibleDuplicate = true`. "Aberta" = ambulatorial e fora de duplicada/cancelada.
3. **Transição automática.** Exames e consultas pertencem à **AIH**. A AIH ambulatorial "Em tratativa pelo NIR" vai para "Pronto para envio" quando, após um `PATCH` **ou `DELETE`** em exame ou consulta dela, ela tem **ao menos um item (exame ou consulta) e todos concluídos (nenhum pendente nem em acompanhamento)**. AIH sem nenhum exame e sem nenhuma consulta **não** é promovida: o pit stop confirma os documentos, a AIH entra em tratativa vazia e o NIR lança os itens em seguida. **Sentido inverso:** AIH em "Pronto para envio" que ganha exame/consulta pendente (`POST`) ou tem um item reaberto (`PATCH` → `Pendente`) volta para "Em tratativa pelo NIR" (item já concluído não rebaixa; só "Pronto para envio" é rebaixada). A resposta traz `meta.aihStatusAlterado` (qualquer sentido) e `meta.aihsPromovidas` (só promoções) (por isso o `DELETE` de exame/consulta devolve `200` com corpo, e não `204`). A regra roda no back para valer igual em qualquer tela e não depender do front.
4. **Limites de contato, por AIH e motivo** (em `src/constants/contactLimits.js`): Exames 5, Consulta 5, Cirurgia 3. Contatos pertencem à AIH (`/aihs/:aihId/contacts`); duas AIHs do mesmo paciente têm limites independentes. Ao atingir, `409 LIMITE_TENTATIVAS` com `details.canCancelAih = true`. Nada é cancelado automaticamente. A contagem e a gravação são atômicas (transação + `pg_advisory_xact_lock` por AIH; AIHs diferentes não se bloqueiam): requisições simultâneas não passam do limite.
5. **"Resolvida (urgência)"** só vale para urgência (`422 STATUS_INVALIDO_PARA_ORIGEM` em ambulatorial; também há CHECK no banco).
6. `createdAt` da AIH e do contato são gerados pelo servidor.
7. **Exames, consultas e contatos são da AIH**, não do paciente (`GET /patients/:id/summary` reúne os itens das AIHs do paciente).
8. **Checklist (pit-stop).** Um por AIH. Ao marcar **ao menos um** item, a AIH ambulatorial "Novo sem tratativa" vai para "Em tratativa pelo PIT STOP"; com os **quatro** `true`, vai para "Em tratativa pelo NIR" (sem exames e consultas; um primeiro `PUT` já completo passa pelas duas etapas). O checklist nunca leva a "Pronto para envio" e desmarcar itens depois não rebaixa o status.
9. **Data de agendamento.** Exames têm `scheduledAt` com **data e hora** (ISO 8601, devolvido em UTC) e consultas só data (`YYYY-MM-DD`): opcional ao criar, obrigatória para qualquer status diferente de "Pendente" (`422 AGENDAMENTO_OBRIGATORIO`; também há CHECK no banco). O exame não tem mais vencimento (`dueDate` removido; migração `003_agendamento_exames_consultas.sql`). A observação (`notes`) se altera com `PATCH /exams/:id` e `PATCH /consultations/:id`.
10. **Fluxo de status da AIH ambulatorial.** Automáticas: Novo sem tratativa → Em tratativa pelo PIT STOP (ao marcar ao menos um item do checklist) → Em tratativa pelo NIR (quatro itens) → Pronto para envio (todos os exames e consultas concluídos; volta a NIR se entrar item não concluído). Manuais, via `PATCH /aihs/:id/status`: Pronto para envio → Enviado aguardando regulação → Aguardando agendamento → Agendada → Cirurgia executada **ou** Cirurgia cancelada (`AIH cancelada` também vale até Aguardando agendamento). Outra combinação: `409 TRANSICAO_STATUS_INVALIDA` com `details.allowed`. O `GET /aihs/:id` traz `allowedNextStatuses`. Os estados finais (Cirurgia executada/cancelada, AIH cancelada/duplicada) não contam como AIH "aberta" na duplicidade e no dashboard.
11. Paginação padrão `page=1`, `pageSize=20`, máximo 100.

### Interpretações que vale confirmar

- **Limite de contatos** conta todas as tentativas da **AIH** por motivo (não só "Não compareceu" na cirurgia). Na migração 002, os contatos antigos sem AIH são ligados à AIH ambulatorial aberta mais recente do paciente.
- **Urgência não conta como AIH "aberta"** na detecção de duplicidade nem no dashboard de exames.
- **Códigos SIGTAP** em `src/constants/procedures.js` são **de exemplo**; valide contra a tabela oficial do DATASUS.
- **Regra 3:** olha só a AIH do item alterado e exige ao menos um item, exame **ou** consulta (antes exigia "ao menos um exame" do paciente). Uma AIH que só tem consulta pode ser promovida; uma AIH vazia, não.
- **"Concluído" na regra 3** agora exige tudo concluído: "Em acompanhamento" também bloqueia a promoção (`READINESS_BLOCKING_STATUSES` em `src/constants/rules.js`). Item novo não concluído numa AIH em "Pronto para envio" a devolve para "Em tratativa pelo NIR".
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

Em `REPOSITORY=memory` (só desenvolvimento/teste) existem os usuários `ti`, `total`, `pitstop`, `callcenter` e `nir`, todos com a senha `Senha@123`. Em produção a memória não cria usuários.

**Perfis** (todos consultam tudo; abaixo, quem altera):

| Perfil | level | Pode alterar |
|---|---|---|
| TI | 100 | tudo, inclusive usuários e permissões (`roles.manage`) |
| Acesso total | 90 | tudo, exceto `roles.manage` e usuários de TI |
| PIT STOP | 10 | checklist |
| Call center | 10 | contatos e **agendamento de exames** (`exams.schedule`) |
| NIR | 10 | exames, consultas, cadastro de AIH, status manual da AIH e marcar duplicada |

`POST /aihs/sync` fica só com TI e Acesso total. A matriz está na migration (fonte da verdade no Postgres) e espelhada em `src/constants/permissions.js` (repositório em memória): se mudar uma, mude a outra. TI altera as permissões de um perfil em `PUT /api/roles/:id/permissions` (o perfil TI é imutável).

**Regras:**

- **Hierarquia.** Um usuário só vê, cria, edita, inativa e redefine a senha de usuários de perfil com `level` menor ou igual ao seu (`403 HIERARQUIA_INSUFICIENTE`). Acesso total nunca mexe em TI.
- **Inativar, não apagar.** `PATCH /users/:id { "active": false }`. Vale na hora: o usuário é lido do banco a cada requisição, e o mesmo vale para mudanças de perfil e de permissões.
- **Último TI.** Não dá para inativar nem rebaixar o último TI ativo (`409 ULTIMO_TI_ATIVO`; a checagem é atômica no banco).
- **Call center agenda o exame** (`exams.schedule`, sem `exams.write`): em `PATCH /exams/:id` só pode informar/alterar `scheduledAt` e passar o exame para "Em acompanhamento" (a data continua obrigatória). Não altera nome, categoria, observações, não remove a data, não volta para "Pendente", não conclui e não mexe em exame concluído. A regra está no service (`assertScheduleOnly`), não só na rota.
- **Senha:** bcrypt (`BCRYPT_COST`, padrão 10), de 8 a 72 bytes. Senha provisória (criação e redefinição) obriga a troca antes de qualquer outra rota. Trocar ou redefinir a senha invalida os tokens antigos.
- **Login:** mensagem igual para usuário inexistente e senha errada; 5 falhas em 15 min (mesmo login e IP) bloqueiam com `429`. O limitador é em memória (uma instância); com várias instâncias, troque por Redis/tabela.
- **Responsável do contato** (`operator`) é o usuário do token. Os cabeçalhos `X-User-Id`/`X-User-Name` deixaram de existir.
- Falta (fora do escopo): refresh token / logout com revogação por token, recuperação de senha por e-mail e log de auditoria de gestão de usuários.
