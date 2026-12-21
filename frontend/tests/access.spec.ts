import {
  expect,
  test,
  type APIResponse,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import type { Product, UserWithTemporaryPassword } from '../src/api/types';
import {
  TEST_MANAGER_PASSWORD,
  TEST_MANAGER_USERNAME,
  WRITE_HEADERS,
} from './test-auth';

async function login(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await page.getByLabel('Nome de usuário', { exact: true }).fill(username);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test('uma aba com a conta anterior não registra pedido em nome do novo usuário', async ({
  page,
  context,
}): Promise<void> => {
  const otherTab: Page = await context.newPage();
  await otherTab.goto('/');
  await expect(
    otherTab.getByRole('button', { name: 'Entrar', exact: true }),
  ).toBeVisible();
  await page.goto('/#novo-pedido');
  await login(page, TEST_MANAGER_USERNAME, TEST_MANAGER_PASSWORD);
  await expect(
    page.getByRole('heading', { name: 'Novo pedido', level: 1 }),
  ).toBeVisible();
  const created: APIResponse = await page.request.post('/api/users', {
    headers: WRITE_HEADERS,
    data: { username: 'operador-outra-aba', role: 'employee' },
  });
  expect(created.status()).toBe(201);
  const account: UserWithTemporaryPassword = await created.json();
  const productResponse: APIResponse = await page.request.post(
    '/api/products',
    {
      headers: WRITE_HEADERS,
      data: { name: 'Empada para duas abas', size: 'party', priceInCents: 450 },
    },
  );
  expect(productResponse.status()).toBe(201);
  const product: Product = await productResponse.json();
  const production: APIResponse = await page.request.post(
    `/api/products/${product.id}/production-entries`,
    {
      headers: WRITE_HEADERS,
      data: { quantity: 8 },
    },
  );
  expect(production.status()).toBe(201);
  await page.reload();
  await page
    .getByLabel('Produto', { exact: true })
    .selectOption(String(product.id));
  await page.getByLabel('Quantidade', { exact: true }).fill('5');

  await login(otherTab, account.user.username, account.temporaryPassword);
  await expect(
    otherTab.getByLabel('Nova senha', { exact: true }),
  ).toBeVisible();
  const changed: APIResponse = await otherTab.request.post(
    '/api/auth/change-password',
    {
      headers: WRITE_HEADERS,
      data: {
        currentPassword: account.temporaryPassword,
        newPassword: 'Senha-ficticia-outra-aba',
      },
    },
  );
  expect(changed.status()).toBe(200);
  await otherTab.reload();
  await expect(otherTab.getByRole('navigation')).toBeVisible();
  const result: Promise<Response> = page.waitForResponse(
    (response: Response): boolean =>
      response.url().endsWith('/api/orders') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  const rejected: Response = await result;
  expect(rejected.status()).toBe(401);
  expect(await rejected.json()).toMatchObject({ code: 'SESSION_CHANGED' });
  await expect(
    page.getByRole('button', { name: 'Entrar', exact: true }),
  ).toBeVisible();
  const current: APIResponse = await otherTab.request.get('/api/auth/me');
  expect(await current.json()).toMatchObject({ id: account.user.id });
  const stock: APIResponse = await otherTab.request.get(
    `/api/products/${product.id}`,
  );
  expect(await stock.json()).toMatchObject({
    stock: { physical: 8, reserved: 0, available: 8 },
  });

  // O catálogo ativo também alimenta as capturas do fluxo de demonstração.
  const manager: APIResponse = await page.request.post('/api/auth/login', {
    headers: WRITE_HEADERS,
    data: { username: TEST_MANAGER_USERNAME, password: TEST_MANAGER_PASSWORD },
  });
  expect(manager.status()).toBe(200);
  const archived: APIResponse = await page.request.delete(
    `/api/products/${product.id}`,
    { headers: WRITE_HEADERS },
  );
  expect(archived.status()).toBe(204);
});

test('Gerência protege a última conta, altera o perfil, desativa, reativa e redefine a senha', async ({
  page,
}): Promise<void> => {
  test.setTimeout(60_000);
  await page.goto('/#usuarios');
  await login(page, TEST_MANAGER_USERNAME, TEST_MANAGER_PASSWORD);
  await page
    .getByRole('button', {
      name: `Desativar ${TEST_MANAGER_USERNAME}`,
      exact: true,
    })
    .click();
  await page.getByRole('button', { name: 'Confirmar desativação' }).click();
  await expect(
    page.getByText(
      'O sistema precisa manter pelo menos uma conta ativa de Gerência.',
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  const username: string = 'conta-administrada';
  const created: APIResponse = await page.request.post('/api/users', {
    headers: WRITE_HEADERS,
    data: { username, role: 'employee' },
  });
  expect(created.status()).toBe(201);
  const account: UserWithTemporaryPassword = await created.json();
  await page.getByRole('button', { name: 'Atualizar usuários' }).click();
  const row: Locator = page.getByRole('row').filter({ hasText: username });
  await row
    .getByRole('button', { name: `Alterar perfil de ${username}` })
    .click();
  await page.getByLabel('Perfil', { exact: true }).selectOption('manager');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(
    row.getByRole('cell', { name: 'Gerência', exact: true }),
  ).toBeVisible();

  await row.getByRole('button', { name: `Desativar ${username}` }).click();
  await page.getByRole('button', { name: 'Confirmar desativação' }).click();
  await expect(row.getByText('Desativado', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: `Reativar ${username}` }).click();
  await page.getByRole('button', { name: 'Confirmar reativação' }).click();
  await expect(row.getByText('Ativo', { exact: true })).toBeVisible();
  await row
    .getByRole('button', { name: `Redefinir senha de ${username}` })
    .click();
  await page.getByRole('button', { name: 'Confirmar redefinição' }).click();
  const password: Locator = page.getByLabel('Senha temporária', {
    exact: true,
  });
  await expect(password).toBeVisible();
  expect(await password.inputValue()).not.toBe(account.temporaryPassword);
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(password).toHaveCount(0);
});

test('Gerência cadastra funcionário, primeiro acesso troca a senha e perfil restringe as telas', async ({
  page,
}): Promise<void> => {
  test.setTimeout(60_000);
  await page.goto('/');
  await login(page, TEST_MANAGER_USERNAME, TEST_MANAGER_PASSWORD);
  await page
    .getByRole('navigation')
    .getByRole('link', { name: 'Usuários', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Usuários', level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Novo usuário' }).click();
  await page
    .getByLabel('Nome de usuário', { exact: true })
    .fill('funcionario-playwright');
  await page.getByLabel('Perfil', { exact: true }).selectOption('employee');
  await page.getByRole('button', { name: 'Cadastrar usuário' }).click();
  const temporaryField: Locator = page.getByLabel('Senha temporária', {
    exact: true,
  });
  await expect(temporaryField).toBeVisible();
  const temporaryPassword: string = await temporaryField.inputValue();
  expect(temporaryPassword.length).toBeGreaterThan(10);
  await page.getByRole('button', { name: 'Concluir', exact: true }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();

  await login(page, 'funcionario-playwright', temporaryPassword);
  await expect(page.getByLabel('Nova senha', { exact: true })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  const newPassword: string = 'Funcionario-ficticio-987';
  await page.getByLabel('Senha atual', { exact: true }).fill(temporaryPassword);
  await page.getByLabel('Nova senha', { exact: true }).fill(newPassword);
  await page
    .getByLabel('Confirmar nova senha', { exact: true })
    .fill(newPassword);
  await page
    .getByRole('button', { name: 'Alterar senha', exact: true })
    .click();
  await expect(
    page
      .getByRole('navigation')
      .getByRole('link', { name: 'Retiradas pendentes' }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('navigation')
      .getByRole('link', { name: 'Usuários', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('navigation')
    .getByRole('link', { name: 'Produtos', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Produtos', level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo produto' })).toHaveCount(
    0,
  );
  await page.goto('/#usuarios');
  await expect(
    page.getByRole('heading', { name: 'Usuários', level: 1 }),
  ).toHaveCount(0);
  await page
    .getByRole('navigation')
    .getByRole('link', { name: 'Estoque', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Registrar entrada' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Entrar', exact: true }),
  ).toBeVisible();
});
