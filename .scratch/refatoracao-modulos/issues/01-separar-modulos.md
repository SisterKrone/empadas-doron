# Separar responsabilidades de produtos, pedidos e banco

Status: resolved

Registro retrospectivo de trabalho concluído no commit `bce96302f7d36efd360ec3cbc40630d4e1c0c1ef`.

- Organização em `product/`, `order/` e `database/`, com controllers delegando aos serviços e migração inicial em arquivo próprio.
- Revisão confirmou as nove rotas, o SQL da migração 1 e os limites das transações.
- Validação do commit: tipagem, lint, build e `git diff --check` aprovados. Passaram 1 teste unitário e 12 testes e2e com PostgreSQL no Docker.
- A convenção adotada está em [backend/AGENTS.md](../../../backend/AGENTS.md).
