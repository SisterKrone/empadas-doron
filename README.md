# Empadas Doron

API em NestJS, TypeScript e PostgreSQL 17 para cadastrar salgados, registrar produção, reservar estoque em pedidos e confirmar retiradas. A primeira entrega atende a uma retirada por pedido.

## Executar com Docker Compose

Com o Docker Desktop em execução, abra um terminal na raiz do repositório. Se você ainda não tem um `.env`, copie o arquivo de exemplo e escolha uma senha local para `POSTGRES_PASSWORD`.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up --build -d
docker compose logs -f api
```

A API está em `http://localhost:3000`. Ela aplica a migração ao iniciar. O PostgreSQL usa a porta local `5432` e um volume persistente. Em um banco já criado, mantenha no `.env` a senha usada ao inicializar o volume. `docker compose down` encerra os serviços e conserva os dados.

Para executar só o banco no Docker, use `docker compose up -d db`. Se a API já estiver rodando no Compose, libere sua porta com `docker compose stop api`. Abra outro PowerShell na raiz e informe a mesma senha do `.env` nas configurações da API:

```powershell
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '5432'
$env:PGUSER = 'doron'
$env:PGDATABASE = 'empadas_doron'
$env:PGPASSWORD = Read-Host 'Senha local do PostgreSQL'
npm.cmd --prefix backend ci
npm.cmd --prefix backend run start:dev
```

## Rotas para o Postman

| Método e rota | Operação |
| --- | --- |
| `POST /products` | Cadastrar um produto com saldo zero. |
| `GET /products` | Listar os produtos ativos. |
| `GET /products/:productId` | Consultar um produto e seus saldos. |
| `PATCH /products/:productId` | Alterar o nome ou o preço vigente. |
| `DELETE /products/:productId` | Desativar um produto. Responde `204` e preserva seu histórico. |
| `POST /products/:productId/production-entries` | Lançar uma entrada de produção, inclusive para um produto desativado. |
| `POST /orders` | Registrar um pedido e reservar estoque. |
| `GET /orders/pickups/pending` | Listar as retiradas pendentes na ordem da fila. |
| `GET /orders/:orderId` | Consultar um pedido, os preços praticados e os dados da retirada. |
| `POST /orders/:orderId/pickup/confirm` | Confirmar a retirada e efetuar a baixa física. |

O saldo `available` é a diferença entre `physical` e `reserved`. Um produto desativado pode ter saldo positivo e receber produção. Novos pedidos exigem um produto ativo, e retiradas já reservadas continuam elegíveis para confirmação.

### Preparar o pedido

No Postman, use `http://localhost:3000` como URL base e `Body → raw → JSON` para as requisições com corpo. Copie o `id` retornado ao cadastrar o produto e substitua `:productId` nas próximas URLs. Os valores enviados em `priceInCents` representam centavos.

1. Envie `POST /products` para cadastrar o produto fictício.

   ```json
   { "name": "Empada de frango (demonstração)", "priceInCents": 450 }
   ```

2. Envie `POST /products/:productId/production-entries` para lançar 8 unidades.

   ```json
   { "quantity": 8 }
   ```

3. Envie `POST /orders` substituindo `1` pelo ID do produto. Os valores de `preparation` são `fried` (frito) e `frozen` (congelado). `customerName` e `scheduledAt` são opcionais. Quando enviada, a previsão deve incluir data, hora e fuso no formato ISO 8601.

   ```json
   { "items": [{ "productId": 1, "preparation": "fried", "quantity": 5 }] }
   ```

   A resposta `201` inclui o `id` do pedido, `totalInCents: 2250` e `pickup.status: "pending"`. Se faltar estoque, a resposta `409` informa, em `shortages`, o produto, as quantidades solicitada e disponível e a diferença que falta. A tentativa recusada cria zero pedidos e zero reservas.

### Confirmar a retirada

1. Consulte `GET /products/:productId` e confira `stock` com 8 físicas, 5 reservadas e 3 disponíveis.
2. Envie `POST /orders/:orderId/pickup/confirm` com corpo vazio, usando o ID retornado ao criar o pedido. A resposta `200` traz `pickup.status: "confirmed"` e o horário efetivo em `pickup.confirmedAt`.
3. Consulte novamente o produto. O resultado esperado é `{"physical":3,"reserved":0,"available":3}`. Ao repetir a confirmação, a resposta traz `Retirada já confirmada` e mantém o horário da primeira confirmação e o mesmo saldo.

Para demonstrar o histórico de preço, envie `PATCH /products/:productId` com `{"priceInCents":500}` e consulte `GET /orders/:orderId`. O pedido já registrado continua totalizando R$ 22,50.

### Consultar a fila de retiradas

Envie `GET /orders/pickups/pending`. A resposta `200` é uma lista com `orderId`, `customerName`, `createdAt`, `scheduledAt` e os itens do pedido. Cada item inclui o produto, o nome registrado no pedido, o preparo e a quantidade.

Os pedidos com previsão aparecem do horário mais antigo ao mais recente. Pedidos sem previsão ficam no fim. Empates seguem a data de criação e depois o ID. Use `orderId` para abrir `GET /orders/:orderId` ou confirmar em `POST /orders/:orderId/pickup/confirm`. Ao confirmar, o pedido sai da fila. Uma fila vazia retorna `[]`.

## Testes automatizados

Use Node.js 24 e um banco PostgreSQL local de desenvolvimento ou teste. As requisições da suíte de integração passam pela API e usam um esquema isolado, criado e removido no banco apontado por `TEST_DATABASE_URL`. O usuário da conexão precisa ter permissão para criar esquemas nesse banco. Troque `SENHA_LOCAL` pela senha local na URL, com os caracteres especiais codificados para URL quando necessário.

```powershell
docker compose up -d db
npm.cmd --prefix backend ci
npm.cmd --prefix backend test -- --runInBand
$env:TEST_DATABASE_URL = 'postgresql://doron:SENHA_LOCAL@127.0.0.1:5432/empadas_doron'
npm.cmd --prefix backend run test:e2e -- --runInBand
```

Sem `TEST_DATABASE_URL`, a suíte que usa PostgreSQL é ignorada. Com a variável definida, ela verifica as regras de falta de estoque, concorrência, preparos, reajuste de preço, confirmação repetida e desativação de produtos.
