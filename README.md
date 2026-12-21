# Empadas Doron

Sistema de gestão de pedidos com API em NestJS, TypeScript e PostgreSQL 17 e interface web em React, TypeScript, Vite e Tailwind CSS. Permite cadastrar salgados, registrar produção, reservar estoque em pedidos e confirmar retiradas, com acesso individual por perfil. A primeira entrega atende a uma retirada por pedido.

## Executar com Docker Compose

Com o Docker Desktop em execução, abra um terminal na raiz do repositório. Se você ainda não tem um `.env`, copie o arquivo de exemplo e escolha uma senha local para `POSTGRES_PASSWORD`.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up --build -d
docker compose logs -f api
```

A API está em `http://localhost:3000`. Ela aplica a migração ao iniciar. O PostgreSQL usa a porta local `5432` e um volume persistente. Em um banco já criado, mantenha no `.env` a senha usada ao inicializar o volume. `docker compose down` encerra os serviços e conserva os dados.

### Criar a primeira conta de Gerência

Com o serviço `api` em execução, execute uma vez no terminal local, substituindo `gerente` pelo nome de usuário desejado:

```powershell
docker compose exec api node dist/user/cli.js bootstrap gerente
```

O comando cria a primeira conta e exibe uma senha temporária apenas no terminal. Use-a no login e escolha uma senha própria com 15 a 128 caracteres no primeiro acesso. Depois, cadastre as demais contas na tela Usuários. O comando `bootstrap` recusa a operação quando já existem usuários.

Escolha um nome de usuário de 3 a 64 caracteres. São aceitos letras de A a Z sem acentos, algarismos, ponto, hífen e sublinhado. O sistema converte o nome para minúsculas. Guarde a senha temporária fora de gravações e capturas de tela.

Se uma conta ativa de Gerência perder acesso à sua senha, o operador do servidor pode gerar outra senha temporária e revogar as sessões anteriores:

```powershell
docker compose exec api node dist/user/cli.js recover gerente
```

Em execução do backend diretamente no Windows, use os comandos `node backend/dist/user/cli.js bootstrap gerente` e `node backend/dist/user/cli.js recover gerente`, após o build e com as mesmas variáveis de conexão ao PostgreSQL da API.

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

## Executar a interface web

Com a API e o PostgreSQL em execução e Node.js 24 instalado, abra outro PowerShell na raiz do repositório:

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

Abra `http://127.0.0.1:5173` e entre com sua conta. O Vite encaminha as requisições `/api` para `http://127.0.0.1:3000` por meio do proxy local. Se o backend estiver em outra porta, configure `API_PROXY_TARGET` antes de iniciar o Vite. As telas operacionais são:

- **Retiradas pendentes:** fila ordenada pela API, detalhes e confirmação da retirada.
- **Novo pedido:** cliente e previsão opcionais, itens com preparo e quantidade, resumo e registro do pedido com reserva.
- **Produtos:** catálogo, consulta por status e, para a Gerência, cadastro de um ou ambos os tamanhos, edição, desativação e reativação.
- **Estoque:** consulta de saldos físico, reservado e disponível por tamanho, registro e histórico de produção com responsáveis. A consulta por ID também permite operar produtos desativados.
- **Usuários:** disponível para a Gerência, com cadastro, troca de perfil, redefinição de senha, desativação e reativação.

Gerentes e funcionários podem registrar pedidos, confirmar retiradas, consultar o catálogo e lançar produção. Apenas a Gerência administra produtos, preços e usuários. A última conta ativa de Gerência é protegida contra desativação ou rebaixamento de perfil.

O acesso utiliza uma sessão de 12 horas em cookie `HttpOnly` com `SameSite=Strict`. As senhas são armazenadas como hashes scrypt. Alterar o perfil, redefinir a senha ou desativar a conta revoga suas sessões. Ao trocar a própria senha, o usuário recebe uma nova sessão. O ambiente Compose local usa HTTP em loopback. Ao publicar atrás de HTTPS, configure `COOKIE_SECURE=true` e mantenha a API e o frontend na mesma origem.

A API confere a sessão novamente antes de confirmar gravações de produtos, preços, produção, pedidos e retiradas. Se uma edição de preço ficar aguardando o produto no banco e a conta perder o acesso nesse intervalo, a API responde `401` e o preço anterior continua valendo.

Cada aba envia o ID do usuário exibido em `X-Doron-User-Id`. Se o login mudar em outra aba, a API recusa a operação com `401 SESSION_CHANGED` antes de gravá-la. O servidor identifica o responsável pelo cookie de sessão. No Postman, esse cabeçalho de conferência é opcional.

A API limita as tentativas de login com falha ou ainda em andamento a 8 por combinação de usuário e IP e 40 por IP em uma janela de 15 minutos. Ao atingir o limite, responde `429`. Os contadores ficam na memória de cada processo da API.

### Demonstração pela interface

1. Entre com uma conta de Gerência, abra Produtos, cadastre `Empada de frango (demonstração)`, selecione Festa com preço de `4,50` e Lanche com preço de `6,00`.
2. Em Estoque, selecione a empada Festa e registre uma entrada de 8 unidades. Registre 2 unidades separadamente para a empada Lanche.
3. Em Novo pedido, informe um cliente fictício, selecione a empada Festa, escolha o preparo, informe 5 unidades e registre. O total será R$ 22,50.
4. Em Estoque, confirme os saldos da empada Festa de 8 físicas, 5 reservadas e 3 disponíveis. A empada Lanche permanece com 2 físicas, 0 reservadas e 2 disponíveis.
5. Em Retiradas pendentes, abra o novo pedido, confirme a retirada e consulte Estoque. Os saldos da empada Festa serão 3 físicas, 0 reservadas e 3 disponíveis.

Para conferir uma recusa integral, tente registrar um pedido de 4 unidades após o passo 5. A API informa que falta 1 unidade e o estoque permanece com 3 unidades disponíveis. Use dados fictícios em um ambiente de desenvolvimento para repetir a demonstração.

### Organização do frontend

- `frontend/src/features/` reúne as páginas e componentes por funcionalidade.
- `frontend/src/api/` centraliza as chamadas HTTP e os tipos dos contratos com o backend.
- `frontend/src/components/` e `frontend/src/shared/` contêm componentes de interface e funções de formatação reutilizados entre páginas.

## Rotas para o Postman

Use a mesma URL base `http://localhost:3000` durante toda a sessão. Adicione o header `X-Doron-Request: 1` a todas as requisições `POST`, `PATCH` e `DELETE`. Envie inicialmente `POST /auth/login` com `Content-Type: application/json` e corpo `{"username":"gerente","password":"SUA_SENHA"}`. O Postman guarda o cookie de sessão no Cookie Jar e o envia nas próximas requisições. Se a resposta tiver `mustChangePassword: true`, envie `POST /auth/change-password` com `{"currentPassword":"SENHA_TEMPORARIA","newPassword":"SUA_NOVA_SENHA"}` antes de usar as rotas operacionais.

| Método e rota | Operação |
| --- | --- |
| `POST /auth/login` | Iniciar sessão; retorna o usuário e configura o cookie. |
| `GET /auth/me` | Consultar o usuário da sessão. |
| `POST /auth/change-password` | Alterar a senha e substituir a sessão. |
| `POST /auth/logout` | Encerrar a sessão, resposta `204`. |
| `GET /users` | Listar contas (Gerência). |
| `POST /users` | Cadastrar conta com `username` e `role` (`manager` ou `employee`), retornando usuário e senha temporária (Gerência). |
| `PATCH /users/:userId` | Alterar `role` (Gerência). |
| `PATCH /users/:userId/deactivate` | Desativar conta e revogar sessões (Gerência). |
| `PATCH /users/:userId/reactivate` | Reativar conta (Gerência). |
| `POST /users/:userId/reset-password` | Gerar senha temporária e revogar sessões (Gerência). |
| `POST /products` | Cadastrar um produto de tamanho obrigatório com saldo zero. |
| `POST /products/batch` | Cadastrar um ou dois tamanhos com preços próprios em uma única transação. |
| `GET /products` | Listar os produtos ativos. |
| `GET /products?includeInactive=true` | Listar produtos ativos e desativados. |
| `GET /products/:productId` | Consultar um produto e seus saldos. |
| `PATCH /products/:productId` | Alterar o nome ou o preço vigente. |
| `DELETE /products/:productId` | Desativar um produto. Responde `204` e preserva seu histórico. |
| `PATCH /products/:productId/reactivate` | Reativar o mesmo produto, preservando seu ID e saldo. |
| `POST /products/:productId/production-entries` | Lançar uma entrada de produção, inclusive para um produto desativado. |
| `GET /products/:productId/production-entries` | Consultar entradas de produção e seus responsáveis. |
| `POST /orders` | Registrar um pedido e reservar estoque. |
| `GET /orders/pickups/pending` | Listar as retiradas pendentes na ordem da fila. |
| `GET /orders/:orderId` | Consultar um pedido, os preços praticados e os dados da retirada. |
| `POST /orders/:orderId/pickup/confirm` | Confirmar a retirada e efetuar a baixa física. |

O saldo `available` é a diferença entre `physical` e `reserved`. Um produto desativado pode ter saldo positivo e receber produção. Novos pedidos exigem um produto ativo, e retiradas já reservadas continuam elegíveis para confirmação.

As respostas incluem `registeredBy` no pedido, `pickup.confirmedBy` na confirmação e `performedBy` nas entradas de produção. Cada responsável tem `id` e `username`. A primeira confirmação preserva a identidade do usuário mesmo em tentativas repetidas. Na migração 003, registros antigos mantêm valor `null` para a autoria desconhecida. A API responde `401` sem sessão válida e `403` quando uma operação exige permissão adicional ou a troca obrigatória da senha temporária.

O campo `size` representa o tamanho (`party` = Festa, `snack` = Lanche). Cada combinação de nome e tamanho é única, inclusive para produtos desativados, e os tamanhos possuem preços e estoques independentes. O tamanho do produto permanece fixo após o cadastro. Os preparos frito e congelado compartilham o saldo do mesmo tamanho. O nome, o tamanho e o preço registrado são apresentados no pedido e mantidos no histórico.

A migração 002 adiciona o tamanho às tabelas de produtos e itens dos pedidos. Os registros provisórios existentes antes da migração recebem o tamanho Lanche e mantêm seus IDs, saldos e histórico. Se a base anterior tiver nomes duplicados (considerando também produtos desativados e diferenças de maiúsculas/minúsculas), a migração será revertida integralmente e informará qual nome precisa ser ajustado antes de uma nova tentativa. A migração também será revertida se um nome legado exceder a capacidade de indexação do PostgreSQL. Nesses casos, ajuste os nomes na versão anterior antes de executar novamente a migração.

### Cadastrar os dois tamanhos

Envie `POST /products/batch` com um nome e os tamanhos desejados. O exemplo cadastra os dois tamanhos com valores individuais em centavos:

```json
{
  "name": "Coxinha de frango (demonstração)",
  "variants": [
    { "size": "party", "priceInCents": 150 },
    { "size": "snack", "priceInCents": 600 }
  ]
}
```

A resposta `201` contém uma lista com os dois produtos, seus IDs, tamanhos e preços. Se algum tamanho com esse nome já existir, inclusive desativado, a API responde `409`, informa o tamanho existente e recusa o cadastro inteiro. Para voltar a vender um produto desativado, use `PATCH /products/:productId/reactivate` com corpo vazio. O saldo e o histórico ficam vinculados ao mesmo ID.

### Preparar o pedido

No Postman, use `http://localhost:3000` como URL base e `Body → raw → JSON` para as requisições com corpo. Copie o `id` retornado ao cadastrar o produto e substitua `:productId` nas próximas URLs. Os valores enviados em `priceInCents` representam centavos.

1. Envie `POST /products` para cadastrar o produto fictício.

   ```json
   { "name": "Empada de frango (demonstração)", "size": "party", "priceInCents": 450 }
   ```

2. Envie `POST /products/:productId/production-entries` para lançar 8 unidades.

   ```json
   { "quantity": 8 }
   ```

3. Envie `POST /orders` substituindo `1` pelo ID do produto. Os valores de `preparation` são `fried` (frito) e `frozen` (congelado). `customerName` e `scheduledAt` são opcionais. Quando enviada, a previsão deve incluir data, hora e fuso no formato ISO 8601.

   ```json
   { "items": [{ "productId": 1, "preparation": "fried", "quantity": 5 }] }
   ```

   A resposta `201` inclui o `id` do pedido, `totalInCents: 2250`, o tamanho dos itens e `pickup.status: "pending"`. Se faltar estoque, a resposta `409` informa, em `shortages`, o produto, seu tamanho, as quantidades solicitada e disponível e a diferença que falta. A tentativa recusada cria zero pedidos e zero reservas.

### Confirmar a retirada

1. Consulte `GET /products/:productId` e confira `stock` com 8 físicas, 5 reservadas e 3 disponíveis.
2. Envie `POST /orders/:orderId/pickup/confirm` com corpo vazio, usando o ID retornado ao criar o pedido. A resposta `200` traz `pickup.status: "confirmed"` e o horário efetivo em `pickup.confirmedAt`.
3. Consulte novamente o produto. O resultado esperado é `{"physical":3,"reserved":0,"available":3}`. Ao repetir a confirmação, a resposta traz `Retirada já confirmada` e mantém o horário da primeira confirmação e o mesmo saldo.

Para demonstrar o histórico de preço, envie `PATCH /products/:productId` com `{"priceInCents":500}` e consulte `GET /orders/:orderId`. O pedido já registrado continua totalizando R$ 22,50.

### Consultar a fila de retiradas

Envie `GET /orders/pickups/pending`. A resposta `200` é uma lista com `orderId`, `customerName`, `createdAt`, `scheduledAt` e os itens do pedido. Cada item inclui o produto, o nome e o tamanho registrados, o preparo e a quantidade.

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

Sem `TEST_DATABASE_URL`, as suítes que usam PostgreSQL são ignoradas. Com a variável definida, elas verificam as regras de falta de estoque, concorrência, preparos, preços e tamanhos, confirmação repetida, desativação, reativação, cadastro conjunto e migração dos registros antigos. Também cobrem a troca obrigatória de senha, os limites de cada perfil, a revogação de sessões, a proteção da última Gerência e a autoria das operações.

### Testes e build do frontend

Com as dependências do backend e do frontend instaladas, e a variável `TEST_DATABASE_URL` definida conforme a seção anterior, execute na raiz:

```powershell
npm.cmd --prefix backend run build
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend exec -- playwright install chromium
npm.cmd --prefix frontend test
```

O Playwright inicia a própria interface na porta 5174 e uma API de teste na porta 3301 com um esquema PostgreSQL exclusivo e temporário. A suíte cria uma conta fictícia de Gerência e verifica o primeiro acesso, o gerenciamento de contas, as permissões e a troca de usuário entre abas. Os cenários operacionais verificam o cadastro dos dois tamanhos, a recusa de duplicatas, os saldos independentes, a recusa por estoque insuficiente, o registro e confirmação do pedido, a consulta dos saldos e a desativação e reativação. O esquema é removido ao finalizar o teste. A variável `TEST_DATABASE_URL` é obrigatória para este teste.
