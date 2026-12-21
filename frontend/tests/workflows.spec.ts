import {
  expect,
  test,
  type APIResponse,
  type Locator,
  type Page,
  type Request,
  type Response,
  type Route,
  type TestInfo,
} from '@playwright/test';
import type { Order, PricedItem, Product } from '../src/api/types';
import { formatMoney } from '../src/shared/format';
import {
  TEST_MANAGER_PASSWORD,
  TEST_MANAGER_USERNAME,
  WRITE_HEADERS,
} from './test-auth';

test.beforeEach(async ({ page }): Promise<void> => {
  const response: APIResponse = await page.request.post('/api/auth/login', {
    headers: WRITE_HEADERS,
    data: { username: TEST_MANAGER_USERNAME, password: TEST_MANAGER_PASSWORD },
  });
  expect(response.status()).toBe(200);
});

async function openPage(page: Page, name: string): Promise<void> {
  await page
    .getByRole('navigation')
    .getByRole('link', { name, exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name, exact: true, level: 1 }),
  ).toBeVisible();
}

function productRow(page: Page, name: string, size: string): Locator {
  return page
    .getByRole('row')
    .filter({ hasText: name })
    .filter({ hasText: size });
}

async function verifyStock(
  page: Page,
  name: string,
  size: string,
  balances: string[],
): Promise<void> {
  const row: Locator = productRow(page, name, size);
  const cells: Locator = row.getByRole('cell');
  await expect(row).toHaveCount(1);
  for (const [index, balance] of balances.entries()) {
    await expect(cells.nth(-3 + index)).toHaveText(balance);
  }
}

async function captureScreen(
  page: Page,
  testInfo: TestInfo,
  filename: string,
): Promise<void> {
  await page.evaluate((): void => window.scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath(filename),
    fullPage: true,
  });
}

test('cadastro, produção, reserva, falta e retirada afetam os saldos reais', async ({
  page,
}, testInfo: TestInfo): Promise<void> => {
  test.setTimeout(60_000);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Retiradas pendentes', level: 1 }),
  ).toBeVisible();

  await openPage(page, 'Produtos');
  await page.getByRole('button', { name: 'Novo produto' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Empada fictícia');
  await page.getByRole('checkbox', { name: 'Festa', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Lanche', exact: true }).check();
  await page.getByLabel('Preço Festa (R$)', { exact: true }).fill('4,50');
  await page.getByLabel('Preço Lanche (R$)', { exact: true }).fill('6,00');
  await captureScreen(page, testInfo, 'cadastro-tamanhos.png');
  const createdProduct: Promise<Response> = page.waitForResponse(
    (response: Response): boolean =>
      response.url().endsWith('/api/products/batch') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Cadastrar produto' }).click();
  const result: Response = await createdProduct;
  expect(result.status()).toBe(201);
  const products: Product[] = await result.json();
  const party: Product | undefined = products.find(
    (product: Product): boolean => product.size === 'party',
  );
  const snack: Product | undefined = products.find(
    (product: Product): boolean => product.size === 'snack',
  );
  expect(party?.priceInCents).toBe(450);
  expect(snack?.priceInCents).toBe(600);
  if (!party || !snack)
    throw new Error('Os dois tamanhos são necessários para a demonstração.');
  const productId: string = String(party.id);
  await expect(productRow(page, 'Empada fictícia', 'Festa')).toContainText(
    /R\$\s*4,50/,
  );
  await expect(productRow(page, 'Empada fictícia', 'Lanche')).toContainText(
    /R\$\s*6,00/,
  );

  await openPage(page, 'Estoque');
  await page.getByLabel('Produto', { exact: true }).selectOption(productId);
  await page.getByLabel('Quantidade', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Registrar entrada' }).click();
  await verifyStock(page, 'Empada fictícia', 'Festa', ['8', '0', '8']);
  await page
    .getByLabel('Produto', { exact: true })
    .selectOption(String(snack.id));
  await page.getByLabel('Quantidade', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Registrar entrada' }).click();
  await verifyStock(page, 'Empada fictícia', 'Lanche', ['2', '0', '2']);

  await openPage(page, 'Novo pedido');
  await page.getByLabel('Cliente', { exact: true }).fill('Cliente fictício');
  await page
    .getByLabel('Previsão de retirada', { exact: true })
    .fill('2026-12-30T15:00');
  await page.getByLabel('Produto', { exact: true }).selectOption(productId);
  await page.getByLabel('Quantidade', { exact: true }).fill('5');
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page
    .getByLabel('Produto', { exact: true })
    .nth(1)
    .selectOption(productId);
  await page
    .getByLabel('Preparo', { exact: true })
    .nth(1)
    .selectOption('frozen');
  await page.getByLabel('Quantidade', { exact: true }).nth(1).fill('4');
  const rejected: Promise<Response> = page.waitForResponse(
    (response: Response): boolean =>
      response.url().endsWith('/api/orders') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  expect((await rejected).status()).toBe(409);
  await expect(page.getByText(/Faltam: 1/)).toBeVisible();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Empada fictícia — Festa' }),
  ).toContainText('Faltam: 1');
  await expect(
    page.getByText('Nenhum item foi reservado nesta tentativa.'),
  ).toBeVisible();
  await page
    .getByLabel('Produto', { exact: true })
    .nth(0)
    .selectOption(String(snack.id));
  await page.getByLabel('Quantidade', { exact: true }).nth(0).fill('3');
  const rejectedSnack: Promise<Response> = page.waitForResponse(
    (response: Response): boolean =>
      response.url().endsWith('/api/orders') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  expect((await rejectedSnack).status()).toBe(409);
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Empada fictícia — Lanche' }),
  ).toContainText('Faltam: 1');
  await page
    .getByLabel('Produto', { exact: true })
    .nth(0)
    .selectOption(productId);
  await page.getByLabel('Quantidade', { exact: true }).nth(0).fill('1');
  await expect(
    page.getByRole('button', { name: 'Registrar pedido' }),
  ).toBeEnabled();
  await captureScreen(page, testInfo, 'novo-pedido.png');
  const accepted: Promise<Response> = page.waitForResponse(
    (response: Response): boolean =>
      response.url().endsWith('/api/orders') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  const order: Order = await (await accepted).json();
  expect(order.pickup.scheduledAt).not.toBeNull();
  expect(
    order.items.every((item: PricedItem): boolean => item.size === 'party'),
  ).toBe(true);
  await expect(
    page.getByText(`Pedido #${order.id} registrado com sucesso.`),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Pedido registrado' }),
  ).toContainText(TEST_MANAGER_USERNAME);
  await expect(page.getByText(/R\$\s*22,50/)).toBeVisible();

  await openPage(page, 'Estoque');
  await verifyStock(page, 'Empada fictícia', 'Festa', ['8', '5', '3']);
  await verifyStock(page, 'Empada fictícia', 'Lanche', ['2', '0', '2']);
  await page.getByLabel('Produto', { exact: true }).selectOption(productId);
  await expect(
    page
      .getByRole('region', { name: 'Histórico de produção' })
      .getByRole('row')
      .filter({ hasText: '8 un.' }),
  ).toContainText(TEST_MANAGER_USERNAME);
  await captureScreen(page, testInfo, 'estoque.png');
  await openPage(page, 'Produtos');
  await page
    .getByRole('button', { name: 'Editar Empada fictícia — Festa' })
    .click();
  await page.getByLabel('Preço (R$)', { exact: true }).fill('5,00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(productRow(page, 'Empada fictícia', 'Festa')).toContainText(
    /R\$\s*5,00/,
  );
  await captureScreen(page, testInfo, 'produtos.png');

  await openPage(page, 'Retiradas pendentes');
  await expect(page.getByText('Cliente fictício')).toBeVisible();
  await captureScreen(page, testInfo, 'retiradas.png');
  await page.getByRole('button', { name: `Ver pedido #${order.id}` }).click();
  const dialog: Locator = page.getByRole('dialog');
  await expect(
    dialog.getByText(TEST_MANAGER_USERNAME, { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText(/R\$\s*22,50/)).toBeVisible();
  await expect(dialog.getByText(/Empada fictícia — Festa/)).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Confirmar retirada' }).click();
  await dialog.getByRole('button', { name: 'Confirmar entrega' }).click();
  await expect(
    page.getByRole('button', { name: `Ver pedido #${order.id}` }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Retirada confirmada' }),
  ).toContainText(/horário efetivo/i);
  await expect(
    page.getByRole('status').filter({ hasText: 'Retirada confirmada' }),
  ).toContainText(`Confirmado por: ${TEST_MANAGER_USERNAME}`);
  await openPage(page, 'Estoque');
  await verifyStock(page, 'Empada fictícia', 'Festa', ['3', '0', '3']);
  await verifyStock(page, 'Empada fictícia', 'Lanche', ['2', '0', '2']);

  await openPage(page, 'Produtos');
  await page
    .getByRole('button', { name: 'Desativar Empada fictícia — Festa' })
    .click();
  await page.getByRole('button', { name: 'Confirmar desativação' }).click();
  await expect(productRow(page, 'Empada fictícia', 'Festa')).toHaveCount(0);
  await openPage(page, 'Estoque');
  await page.getByLabel('ID do produto').fill(productId);
  await page.getByRole('button', { name: /Consultar/ }).click();
  await verifyStock(page, 'Empada fictícia', 'Festa', ['3', '0', '3']);
  await expect(productRow(page, 'Empada fictícia', 'Festa')).toContainText(
    'Desativado',
  );
  await page.getByLabel('Quantidade', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Registrar entrada' }).click();
  await verifyStock(page, 'Empada fictícia', 'Festa', ['5', '0', '5']);
  await openPage(page, 'Produtos');
  await page
    .getByRole('combobox', { name: 'Status', exact: true })
    .selectOption('inactive');
  await page
    .getByRole('button', { name: 'Reativar Empada fictícia — Festa' })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'reativado' }),
  ).toBeVisible();
  await expect(productRow(page, 'Empada fictícia', 'Festa')).toHaveCount(0);
  const reactivated: Product = await (
    await page.request.get(`/api/products/${party.id}`)
  ).json();
  expect(reactivated.active).toBe(true);
  expect(reactivated.stock).toEqual({ physical: 5, reserved: 0, available: 5 });
});

test('cadastro conjunto recusa tudo se um tamanho já existe', async ({
  page,
}): Promise<void> => {
  const existingResponse: APIResponse = await page.request.post(
    '/api/products',
    {
      headers: WRITE_HEADERS,
      data: { name: 'Pastel de queijo', size: 'snack', priceInCents: 500 },
    },
  );
  expect(existingResponse.status()).toBe(201);
  await page.goto('/#produtos');
  await page.getByRole('button', { name: 'Novo produto' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Pastel de queijo');
  await page.getByRole('checkbox', { name: 'Festa', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Lanche', exact: true }).check();
  await page.getByLabel('Preço Festa (R$)', { exact: true }).fill('2,00');
  await page.getByLabel('Preço Lanche (R$)', { exact: true }).fill('6,00');
  const rejected: Promise<Response> = page.waitForResponse(
    (response: Response): boolean =>
      response.url().endsWith('/api/products/batch') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Cadastrar produto' }).click();
  expect((await rejected).status()).toBe(409);
  await expect(page.getByRole('alert')).toContainText('Lanche');
  await expect(productRow(page, 'Pastel de queijo', 'Festa')).toHaveCount(0);
  await expect(productRow(page, 'Pastel de queijo', 'Lanche')).toContainText(
    /R\$\s*5,00/,
  );
  await page.getByRole('checkbox', { name: 'Lanche', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Cadastrar produto' }).click();
  await expect(productRow(page, 'Pastel de queijo', 'Festa')).toContainText(
    /R\$\s*2,00/,
  );
});

test('fila mantém a ordem da API e confirma retirada de produto desativado', async ({
  page,
}): Promise<void> => {
  const product: Product = await (
    await page.request.post('/api/products', {
      headers: WRITE_HEADERS,
      data: { name: 'Coxinha para fila', priceInCents: 350, size: 'party' },
    })
  ).json();
  await page.request.post(`/api/products/${product.id}/production-entries`, {
    headers: WRITE_HEADERS,
    data: { quantity: 3 },
  });
  const orders: Order[] = [];
  for (const scheduledAt of [
    null,
    '2027-01-02T14:00:00Z',
    '2027-01-01T14:00:00Z',
  ]) {
    const order: Order = await (
      await page.request.post('/api/orders', {
        headers: WRITE_HEADERS,
        data: {
          scheduledAt,
          items: [{ productId: product.id, preparation: 'fried', quantity: 1 }],
        },
      })
    ).json();
    orders.push(order);
  }
  await page.request.delete(`/api/products/${product.id}`, {
    headers: WRITE_HEADERS,
  });

  await page.goto('/');
  const rows: Locator = page.getByRole('row').filter({ hasText: product.name });
  await expect(rows).toHaveCount(3);
  const expectedOrder: Order[] = [orders[2], orders[1], orders[0]];
  for (const [index, order] of expectedOrder.entries()) {
    await expect(rows.nth(index).getByRole('button')).toHaveAccessibleName(
      `Ver pedido #${order.id}`,
    );
  }
  for (const order of expectedOrder) {
    await page.getByRole('button', { name: `Ver pedido #${order.id}` }).click();
    const dialog: Locator = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Confirmar retirada' }).click();
    await dialog.getByRole('button', { name: 'Confirmar entrega' }).click();
    await expect(
      page.getByRole('button', { name: `Ver pedido #${order.id}` }),
    ).toHaveCount(0);
  }
  const finalProduct: Product = await (
    await page.request.get(`/api/products/${product.id}`)
  ).json();
  expect(finalProduct.stock).toEqual({
    physical: 0,
    reserved: 0,
    available: 0,
  });
});

test('a navegação se adapta a uma tela pequena', async ({
  page,
}): Promise<void> => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await openPage(page, 'Produtos');
  await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await openPage(page, 'Estoque');
  await expect(
    page.getByRole('heading', { name: 'Saldo por produto' }),
  ).toBeVisible();
});

test('preserva o resultado do pedido ao tentar navegar durante o registro', async ({
  page,
}): Promise<void> => {
  const product: Product = await (
    await page.request.post('/api/products', {
      headers: WRITE_HEADERS,
      data: {
        name: 'Empada para teste de navegação',
        size: 'party',
        priceInCents: 450,
      },
    })
  ).json();
  await page.request.post(`/api/products/${product.id}/production-entries`, {
    headers: WRITE_HEADERS,
    data: { quantity: 3 },
  });

  await page.goto('/');
  await openPage(page, 'Novo pedido');
  await page
    .getByLabel('Produto', { exact: true })
    .selectOption(String(product.id));
  await page.getByLabel('Quantidade', { exact: true }).fill('2');

  let releaseRequest: () => void = (): void => {};
  const requestDelay: Promise<void> = new Promise<void>((resolve): void => {
    releaseRequest = resolve;
  });
  await page.route('**/api/orders', async (route: Route): Promise<void> => {
    if (route.request().method() === 'POST') await requestDelay;
    await route.continue();
  });

  try {
    const started: Promise<Request> = page.waitForRequest(
      (request: Request): boolean =>
        request.url().endsWith('/api/orders') && request.method() === 'POST',
    );
    await page.getByRole('button', { name: 'Registrar pedido' }).click();
    await started;

    await expect(
      page.getByRole('status').filter({
        hasText: 'Aguarde a conclusão da operação para navegar.',
      }),
    ).toBeVisible();
    const stockLink: Locator = page
      .getByRole('navigation')
      .getByRole('link', { name: 'Estoque' });
    await expect(stockLink).toHaveAttribute('aria-disabled', 'true');
    await stockLink.click({ force: true });
    await expect(
      page.getByRole('heading', { name: 'Novo pedido', level: 1 }),
    ).toBeVisible();

    await page.evaluate(
      (): Promise<void> =>
        new Promise<void>((resolve): void => {
          window.addEventListener('hashchange', (): void => resolve(), {
            once: true,
          });
          history.back();
        }),
    );
    await expect(page).toHaveURL(/#novo-pedido$/);
    await page.evaluate(
      (): Promise<void> =>
        new Promise<void>((resolve): void => {
          window.addEventListener('hashchange', (): void => resolve(), {
            once: true,
          });
          location.hash = '#produtos';
        }),
    );
    await expect(page).toHaveURL(/#novo-pedido$/);
    await expect(
      page.getByRole('heading', { name: 'Novo pedido', level: 1 }),
    ).toBeVisible();

    const completed: Promise<Response> = page.waitForResponse(
      (response: Response): boolean =>
        response.url().endsWith('/api/orders') &&
        response.request().method() === 'POST',
    );
    releaseRequest();
    const response: Response = await completed;
    expect(response.status()).toBe(201);
    const order: Order = await response.json();
    await expect(
      page.getByText(`Pedido #${order.id} registrado com sucesso.`),
    ).toBeVisible();
    await expect(stockLink).not.toHaveAttribute('aria-disabled', 'true');
    await openPage(page, 'Estoque');
    await verifyStock(page, product.name, 'Festa', ['3', '2', '1']);
  } finally {
    releaseRequest();
  }
});

test('totais em centavos preservam precisão até o limite de inteiros seguros', (): void => {
  expect(formatMoney(9_000_001_009_000_001)).toMatch(
    /90\.000\.010\.090\.000,01/,
  );
  expect(formatMoney(450)).toMatch(/4,50/);
});
