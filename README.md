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

Os cinco repositórios Postgres (pacientes, AIHs, exames, consultas, contatos) estão implementados. `GET /aihs?highCost=true|false` filtra por alto custo; o campo vem de `LEFT JOIN procedures_hight_cost` pelo código do procedimento (sem linha na tabela = `false`).

Pontos de atenção ao implementar:
- `sort` nunca deve ser interpolado direto no SQL: mapeie campo → coluna por whitelist.
- O limite de tentativas de contato (`count` + `insert`) deve rodar numa transação para resistir a requisições simultâneas.
- As consultas de duplicidade repetem o filtro do índice parcial (`status NOT IN ('AIH duplicada','AIH cancelada')`) para usá-lo.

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
  middlewares/    errorHandler, validate, notFound, auth (vazio)
  utils/          AppError, asyncHandler, paginação, texto, response
db/               schema.sql, seed.sql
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
| GET | `/dashboard/aih-status` | Contagens: `novas`, `emTratativas`, `prontasEnvio`, `reguladasCore` |
| GET | `/dashboard/pending-exams` | Exames pendentes por categoria (só pacientes com AIH ambulatorial aberta) |
| GET | `/patients` | Lista (`search` por nome/CPF, `page`, `pageSize`) |
| GET | `/patients/:id` | Cabeçalho do paciente |
| GET | `/patients/:id/summary` | Exames e consultas por situação |
| GET | `/patients/:id/aihs` | AIHs do paciente |
| GET | `/aihs` | Lista (`search`, `status`, `procedure`, `specialty`, `highCost`, `origin`, `createdFrom`, `createdTo`, `page`, `pageSize`, `sort`) |
| GET | `/aihs/:id` | Cabeçalho completo da AIH |
| POST | `/aihs` | Cria AIH (`meta.possibleDuplicate`) |
| PATCH | `/aihs/:id/status` | Altera status (`{ "status": "..." }`) |
| POST | `/aihs/:id/duplicate` | Marca como duplicada e fecha (irreversível) |
| GET | `/patients/:patientId/exams` | Lista (`category`, `status`) |
| POST | `/patients/:patientId/exams` | Cria exame |
| PATCH | `/exams/:id` | Atualiza exame (pode promover AIH a "Pronto envio") |
| DELETE | `/exams/:id` | Remove exame |
| GET | `/patients/:patientId/consultations` | Lista consultas |
| POST | `/patients/:patientId/consultations` | Cria consulta |
| PATCH | `/consultations/:id` | Atualiza consulta (pode promover AIH) |
| GET | `/patients/:patientId/contacts` | Tentativas de contato |
| POST | `/patients/:patientId/contacts` | Registra tentativa (valida limite) |
| GET | `/patients/:patientId/contacts/limits` | Tentativas usadas e limite por motivo |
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

curl -X PATCH $B/aihs/35260000001/status -H 'content-type: application/json' -d '{"status":"Em tratativa pelo NIR"}'
curl -X POST  $B/aihs/35260000007/duplicate

# Exames e consultas
curl -X POST $B/patients/1/exams -H 'content-type: application/json' -d '{"name":"Raio-X de tórax","category":"Imagem"}'
curl -X PATCH $B/exams/3 -H 'content-type: application/json' -d '{"status":"Concluído"}'
curl -X POST $B/patients/1/consultations -H 'content-type: application/json' -d '{"specialty":"Cardiologia"}'

# Call center
curl $B/patients/8/contacts/limits
curl -X POST $B/patients/1/contacts -H 'content-type: application/json' \
  -d '{"aihId":"35260000001","reason":"Exames","outcome":"Não atendeu","notes":"Sem resposta"}'

curl $B/lookups
```

## Regras de negócio (nos services)

1. **Urgência é somente leitura.** AIH com `origin = "Urgência"` nasce `"Resolvida (urgência)"`. `PATCH status`, `duplicate` e criação/edição/remoção de exames, consultas e contatos ligados a ela retornam `409 AIH_URGENCIA_SOMENTE_LEITURA`. Paciente que só tem AIHs de urgência também fica sem escrita.
2. **Duplicidade.** `POST /aihs/:id/duplicate` → `"AIH duplicada"` (irreversível; não vale para urgência nem cancelada). Ao criar AIH, se já existir AIH aberta do mesmo paciente com o mesmo `procedureCode`, cria normalmente e devolve `meta.possibleDuplicate = true`. "Aberta" = ambulatorial e fora de duplicada/cancelada.
3. **Transição automática.** AIH ambulatorial "Em tratativa pelo NIR" vai para "Pronto envio" quando, após um `PATCH` em exame ou consulta, o paciente não tem mais pendências (e tinha ao menos um exame). A resposta traz `meta.aihsPromovidas`.
4. **Limites de contato** (em `src/constants/contactLimits.js`): Exames 5, Consulta 5, Cirurgia 3. Ao atingir, `409 LIMITE_TENTATIVAS` com `details.canCancelAih = true`. Nada é cancelado automaticamente.
5. **"Resolvida (urgência)"** só vale para urgência (`422 STATUS_INVALIDO_PARA_ORIGEM` em ambulatorial; também há CHECK no banco).
6. `createdAt` da AIH e do contato são gerados pelo servidor.
7. Paginação padrão `page=1`, `pageSize=20`, máximo 100.

### Interpretações que vale confirmar

- **"Pendente" na regra 3** significa só o status `Pendente`; itens "Em acompanhamento" não bloqueiam a promoção. Para ser mais rígido, acrescente `EM_ACOMPANHAMENTO` em `READINESS_BLOCKING_STATUSES` (`src/constants/rules.js`).
- **Limite de contatos** conta todas as tentativas do paciente por motivo (não por AIH, nem só "Não compareceu" na cirurgia).
- **Urgência não conta como AIH "aberta"** na detecção de duplicidade nem no dashboard de exames.
- **Códigos SIGTAP** em `src/constants/procedures.js` são **de exemplo**; valide contra a tabela oficial do DATASUS.
- Transição automática dispara apenas em `PATCH` (não em `DELETE` de exame).

## Auth

Sem autenticação por enquanto. `src/middlewares/auth.js` está vazio e já plugado em `src/app.js` (comentário indica onde a verificação de token entra).
# API---Gest-o-AIH
