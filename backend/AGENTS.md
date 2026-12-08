# Organização do backend

Ao criar ou ampliar um módulo, agrupe a funcionalidade em `src/<nome>/` e decida a divisão pela responsabilidade de cada parte.

- Use `*.module.ts` para ligar as dependências do NestJS e exportar os serviços que o restante da aplicação pode usar.
- Quando houver rotas HTTP, use `*.controller.ts` para declarar as rotas, receber parâmetros e corpo e encaminhá-los ao serviço. Deixe a validação, as regras de negócio e a orquestração no `*.service.ts`.
- Separe uma responsabilidade em outro arquivo quando ela tiver uma regra própria que outras operações reutilizam ou que possa evoluir separadamente. Mantenha tipos e funções auxiliares perto do único fluxo que os usa, especialmente quando a ordem das etapas ou a transação for importante para entender o comportamento.
- Use tipagem explícita em TypeScript para parâmetros, retornos, dados de entrada e resultados de consultas. Valide o corpo recebido como `unknown` antes de usá-lo como dado do domínio.

## Exemplo da refatoração `bce9630`

`src/product/price-tables.ts` reúne a publicação e a consulta de versões de preço. `src/product/stock.ts` reúne o cálculo do disponível, o bloqueio do produto e a entrada de produção. `src/order/orders.service.ts` mantém juntos a conferência do saldo, o preço praticado, a gravação do pedido e a reserva, pois a operação precisa ser atômica. Ao chamar `PriceTables`, passe o mesmo `PoolClient` da transação do pedido.

Para um módulo novo, siga uma requisição da rota ao serviço e identifique quem controla a transação. Extraia as regras compartilhadas quando isso deixar a sequência do caso de uso mais fácil de seguir.
