import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

interface ProductResponse {
  id: number;
  stock: { physical: number; reserved: number; available: number };
}

interface OrderResponse {
  id: number;
}

interface OrderInput {
  items: {
    productId: number;
    preparation: 'fried' | 'frozen';
    quantity: number;
  }[];
}

interface PendingPickupResponse {
  orderId: number;
  customerName: string | null;
  createdAt: string;
  scheduledAt: string | null;
  items: (OrderInput['items'][number] & { productName: string })[];
}

const testDatabaseUrl: string | undefined = process.env.TEST_DATABASE_URL;
const describeDatabase: typeof describe = testDatabaseUrl
  ? describe
  : describe.skip;

describeDatabase('Empadas Doron com PostgreSQL', () => {
  const schema: string = `doron_test_${randomUUID().replaceAll('-', '')}`;
  const admin: Pool = new Pool({ connectionString: testDatabaseUrl });
  let app: INestApplication<App> | undefined;
  let server: App;

  beforeAll(async (): Promise<void> => {
    await admin.query(`CREATE SCHEMA ${schema}`);
    const pool: Pool = new Pool({
      connectionString: testDatabaseUrl,
      options: `-c search_path=${schema}`,
    });
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(Pool)
      .useValue(pool)
      .compile();
    app = module.createNestApplication<INestApplication<App>>();
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async (): Promise<void> => {
    await app?.close();
    try {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  });

  it('cadastra um produto com estoque zero e permite consultar seu saldo', async (): Promise<void> => {
    const response: request.Response = await request(server)
      .post('/products')
      .send({ name: 'Empada de frango', priceInCents: 450 })
      .expect(201);
    const product: ProductResponse = response.body as ProductResponse;
    await request(server)
      .get(`/products/${product.id}`)
      .expect(200)
      .expect(({ body }: request.Response): void => {
        expect(body).toMatchObject({
          name: 'Empada de frango',
          priceInCents: 450,
          stock: { physical: 0, reserved: 0, available: 0 },
        });
      });
  });

  it('registra produção e reserva no pedido, baixando o físico só na retirada', async (): Promise<void> => {
    const response: request.Response = await request(server)
      .post('/products')
      .send({ name: 'Coxinha de frango', priceInCents: 450 })
      .expect(201);
    const { id }: ProductResponse = response.body as ProductResponse;
    const entry: request.Response = await request(server)
      .post(`/products/${id}/production-entries`)
      .send({ quantity: 8 })
      .expect(201);
    expect(entry.body).toMatchObject({
      productId: id,
      quantity: 8,
    });
    expect(
      Date.parse((entry.body as { occurredAt: string }).occurredAt),
    ).not.toBeNaN();

    const queueBeforeOrder: PendingPickupResponse[] =
      await readPendingPickups();
    const order: request.Response = await request(server)
      .post('/orders')
      .send({ items: [{ productId: id, preparation: 'fried', quantity: 5 }] })
      .expect(201);
    const { id: orderId }: OrderResponse = order.body as OrderResponse;
    expect(order.body).toMatchObject({
      totalInCents: 2250,
      pickup: { status: 'pending', scheduledAt: null, confirmedAt: null },
    });
    const queue: PendingPickupResponse[] = await readPendingPickups();
    expect(queue).toContainEqual(
      expect.objectContaining({
        orderId,
        customerName: null,
        scheduledAt: null,
        items: [
          {
            productId: id,
            productName: 'Coxinha de frango',
            preparation: 'fried',
            quantity: 5,
          },
        ],
      }),
    );
    await request(server)
      .get(`/products/${id}`)
      .expect(200)
      .expect(({ body }: request.Response): void => {
        expect(body).toMatchObject({
          stock: { physical: 8, reserved: 5, available: 3 },
        });
      });

    await request(server)
      .post(`/orders/${orderId}/pickup/confirm`)
      .expect(200)
      .expect(({ body }: request.Response): void => {
        expect(body).toMatchObject({
          pickup: { status: 'confirmed' },
        });
        const { pickup }: { pickup: { confirmedAt: string } } = body as {
          pickup: { confirmedAt: string };
        };
        expect(Date.parse(pickup.confirmedAt)).not.toBeNaN();
      });
    const queueAfterPickup: PendingPickupResponse[] =
      await readPendingPickups();
    expect(queueAfterPickup).toEqual(queueBeforeOrder);
    await request(server)
      .get(`/products/${id}`)
      .expect(200)
      .expect(({ body }: request.Response): void => {
        expect(body).toMatchObject({
          stock: { physical: 3, reserved: 0, available: 3 },
        });
      });
  });

  async function addProduct(
    name: string,
    priceInCents: number,
    quantity: number = 0,
  ): Promise<number> {
    const response: request.Response = await request(server)
      .post('/products')
      .send({ name, priceInCents })
      .expect(201);
    const { id }: ProductResponse = response.body as ProductResponse;
    if (quantity > 0) {
      await request(server)
        .post(`/products/${id}/production-entries`)
        .send({ quantity })
        .expect(201);
    }
    return id;
  }

  async function readStock(id: number): Promise<ProductResponse['stock']> {
    const response: request.Response = await request(server)
      .get(`/products/${id}`)
      .expect(200);
    return (response.body as ProductResponse).stock;
  }

  async function readPendingPickups(): Promise<PendingPickupResponse[]> {
    const response: request.Response = await request(server)
      .get('/orders/pickups/pending')
      .expect(200);
    return response.body as PendingPickupResponse[];
  }

  it('ordena a fila por previsão e mantém os itens na ordem do pedido', async (): Promise<void> => {
    const productId: number = await addProduct('Empada da fila', 450, 20);
    const items: OrderInput['items'] = [
      { productId, preparation: 'frozen', quantity: 2 },
      { productId, preparation: 'fried', quantity: 1 },
    ];
    const early: string = '2026-12-11T12:00:00.000Z';
    const late: string = '2026-12-11T14:00:00.000Z';
    async function registerPickup(
      customerName: string,
      scheduledAt: string | null,
    ): Promise<number> {
      const response: request.Response = await request(server)
        .post('/orders')
        .send({ customerName, scheduledAt, items })
        .expect(201);
      return (response.body as OrderResponse).id;
    }
    const lateId: number = await registerPickup('Mais tarde', late);
    const unscheduledId: number = await registerPickup('Sem previsão', null);
    const firstEarlyId: number = await registerPickup(
      'Primeiro no horário',
      early,
    );
    const secondEarlyId: number = await registerPickup(
      'Segundo no horário',
      early,
    );
    const orderIds: number[] = [
      lateId,
      unscheduledId,
      firstEarlyId,
      secondEarlyId,
    ];
    await request(server)
      .patch(`/products/${productId}`)
      .send({ name: 'Novo nome' })
      .expect(200);

    const queue: PendingPickupResponse[] = await readPendingPickups();
    const listed: PendingPickupResponse[] = queue.filter(
      ({ orderId }: PendingPickupResponse): boolean =>
        orderIds.includes(orderId),
    );
    expect(
      listed.map(({ orderId }: PendingPickupResponse): number => orderId),
    ).toEqual([firstEarlyId, secondEarlyId, lateId, unscheduledId]);
    expect(listed[0]).toMatchObject({
      customerName: 'Primeiro no horário',
      scheduledAt: early,
      items: [
        {
          productId,
          productName: 'Empada da fila',
          preparation: 'frozen',
          quantity: 2,
        },
        {
          productId,
          productName: 'Empada da fila',
          preparation: 'fried',
          quantity: 1,
        },
      ],
    });
    expect(Date.parse(listed[0].createdAt)).not.toBeNaN();
  });

  it('aplica reajustes simultâneos em produtos diferentes na tabela vigente', async (): Promise<void> => {
    const empada: number = await addProduct('Empada de promoção', 450, 2);
    const pastel: number = await addProduct('Pastel de promoção', 500, 2);
    const updated: request.Response[] = await Promise.all([
      request(server).patch(`/products/${empada}`).send({ priceInCents: 475 }),
      request(server).patch(`/products/${pastel}`).send({ priceInCents: 575 }),
    ]);
    expect(
      updated.map((response: request.Response): number => response.status),
    ).toEqual([200, 200]);
    const order: request.Response = await request(server)
      .post('/orders')
      .send({
        items: [
          { productId: empada, preparation: 'frozen', quantity: 1 },
          { productId: pastel, preparation: 'fried', quantity: 1 },
        ],
      })
      .expect(201);
    expect(order.body).toMatchObject({ totalInCents: 1050 });
  });

  it('recusa todos os itens quando só um produto tem quantidade insuficiente', async (): Promise<void> => {
    const empada: number = await addProduct('Empada Sertaneja', 450, 8);
    const coxinha: number = await addProduct('Coxinha Sertaneja', 500, 2);
    const rejected: request.Response = await request(server)
      .post('/orders')
      .send({
        items: [
          { productId: empada, preparation: 'frozen', quantity: 5 },
          { productId: coxinha, preparation: 'fried', quantity: 3 },
        ],
      })
      .expect(409);
    expect(rejected.body).toEqual({
      message: 'Estoque insuficiente.',
      shortages: [
        {
          productId: coxinha,
          productName: 'Coxinha Sertaneja',
          requested: 3,
          available: 2,
          missing: 1,
        },
      ],
    });
    expect(await readStock(empada)).toEqual({
      physical: 8,
      reserved: 0,
      available: 8,
    });
    expect(await readStock(coxinha)).toEqual({
      physical: 2,
      reserved: 0,
      available: 2,
    });
  });

  it('soma os preparos na conferência e na baixa do mesmo produto', async (): Promise<void> => {
    const id: number = await addProduct('Pastel de frango', 500, 8);
    const rejected: request.Response = await request(server)
      .post('/orders')
      .send({
        items: [
          { productId: id, preparation: 'fried', quantity: 5 },
          { productId: id, preparation: 'frozen', quantity: 4 },
        ],
      })
      .expect(409);
    expect(rejected.body).toMatchObject({
      shortages: [{ productId: id, requested: 9, missing: 1 }],
    });
    expect(await readStock(id)).toEqual({
      physical: 8,
      reserved: 0,
      available: 8,
    });

    const accepted: request.Response = await request(server)
      .post('/orders')
      .send({
        items: [
          { productId: id, preparation: 'fried', quantity: 5 },
          { productId: id, preparation: 'frozen', quantity: 2 },
        ],
      })
      .expect(201);
    const order: OrderResponse = accepted.body as OrderResponse;
    expect(await readStock(id)).toEqual({
      physical: 8,
      reserved: 7,
      available: 1,
    });
    await request(server)
      .post(`/orders/${order.id}/pickup/confirm`)
      .expect(200);
    expect(await readStock(id)).toEqual({
      physical: 1,
      reserved: 0,
      available: 1,
    });
  });

  it('permite somente um registro quando dois pedidos disputam três unidades', async (): Promise<void> => {
    const id: number = await addProduct('Pão de queijo', 250, 3);
    const body: OrderInput = {
      items: [{ productId: id, preparation: 'frozen', quantity: 2 }],
    };
    const responses: request.Response[] = await Promise.all([
      request(server).post('/orders').send(body),
      request(server).post('/orders').send(body),
    ]);
    expect(
      responses
        .map((response: request.Response): number => response.status)
        .sort(),
    ).toEqual([201, 409]);
    expect(
      responses.find(
        (response: request.Response): boolean => response.status === 409,
      )?.body,
    ).toMatchObject({
      shortages: [{ productId: id, available: 1, missing: 1 }],
    });
    expect(await readStock(id)).toEqual({
      physical: 3,
      reserved: 2,
      available: 1,
    });
  });

  it('preserva previsão e horário efetivo, mesmo com confirmações simultâneas e repetidas', async (): Promise<void> => {
    const id: number = await addProduct('Empada de bacalhau', 450, 8);
    const order: request.Response = await request(server)
      .post('/orders')
      .send({
        scheduledAt: '2026-12-08T15:00:00-03:00',
        items: [{ productId: id, preparation: 'fried', quantity: 5 }],
      })
      .expect(201);
    const { id: orderId }: OrderResponse = order.body as OrderResponse;
    const endpoint: string = `/orders/${orderId}/pickup/confirm`;
    const before: number = Date.now();
    const results: request.Response[] = await Promise.all([
      request(server).post(endpoint).expect(200),
      request(server).post(endpoint).expect(200),
    ]);
    expect(
      results
        .map(
          (response: request.Response): string =>
            (response.body as { message: string }).message,
        )
        .sort(),
    ).toEqual(['Retirada confirmada', 'Retirada já confirmada']);
    const pickup: { confirmedAt: string } = (
      results[0].body as { pickup: { confirmedAt: string } }
    ).pickup;
    expect(Date.parse(pickup.confirmedAt)).toBeGreaterThanOrEqual(
      before - 1000,
    );
    const expectedPickup: object = {
      status: 'confirmed',
      scheduledAt: '2026-12-08T18:00:00.000Z',
      confirmedAt: pickup.confirmedAt,
    };
    expect(results[1].body).toMatchObject({ pickup: expectedPickup });
    const retried: request.Response = await request(server)
      .post(endpoint)
      .expect(200);
    expect(retried.body).toMatchObject({
      message: 'Retirada já confirmada',
      pickup: expectedPickup,
    });
    expect(await readStock(id)).toEqual({
      physical: 3,
      reserved: 0,
      available: 3,
    });
  });

  it('aplica o reajuste só aos novos pedidos e preserva o preço dos demais produtos', async (): Promise<void> => {
    const id: number = await addProduct('Empada doce', 450, 10);
    const another: number = await addProduct('Boliviano', 675);
    const body: OrderInput = {
      items: [{ productId: id, preparation: 'fried', quantity: 5 }],
    };
    const old: request.Response = await request(server)
      .post('/orders')
      .send(body)
      .expect(201);
    const { id: orderId }: OrderResponse = old.body as OrderResponse;
    await request(server)
      .patch(`/products/${id}`)
      .send({ priceInCents: 500 })
      .expect(200);
    const newOrder: request.Response = await request(server)
      .post('/orders')
      .send(body)
      .expect(201);
    const historical: request.Response = await request(server)
      .get(`/orders/${orderId}`)
      .expect(200);
    expect(newOrder.body).toMatchObject({
      totalInCents: 2500,
      items: [{ unitPriceInCents: 500 }],
    });
    expect(historical.body).toMatchObject({
      totalInCents: 2250,
      items: [{ unitPriceInCents: 450 }],
    });
    const unchanged: request.Response = await request(server)
      .get(`/products/${another}`)
      .expect(200);
    expect(unchanged.body).toMatchObject({ priceInCents: 675 });
  });

  it('exige quantidade explícita e preserva o saldo após dados inválidos', async (): Promise<void> => {
    const id: number = await addProduct('Quibe', 450, 8);
    await request(server)
      .post('/orders')
      .send({ items: [{ productId: id, preparation: 'fried' }] })
      .expect(400);
    await request(server)
      .post('/orders')
      .send({ items: [{ productId: id, preparation: 'fried', quantity: 0 }] })
      .expect(400);
    await request(server)
      .post('/orders')
      .send({ items: [{ productId: id, preparation: 'fried', quantity: 1.5 }] })
      .expect(400);
    await request(server)
      .post('/orders')
      .send({
        scheduledAt: '2026-02-31T15:00:00Z',
        items: [{ productId: id, preparation: 'fried', quantity: 1 }],
      })
      .expect(400);
    expect(await readStock(id)).toEqual({
      physical: 8,
      reserved: 0,
      available: 8,
    });
  });

  it('registra produção de produto desativado e recusa novos pedidos para ele', async (): Promise<void> => {
    const id: number = await addProduct('Empada fora do catálogo', 450);
    await request(server).delete(`/products/${id}`).expect(204);
    await request(server)
      .post(`/products/${id}/production-entries`)
      .send({ quantity: 8 })
      .expect(201);
    const order: request.Response = await request(server)
      .post('/orders')
      .send({ items: [{ productId: id, preparation: 'fried', quantity: 5 }] })
      .expect(409);
    expect(order.body).toMatchObject({
      message: 'Produto inativo.',
      productIds: [id],
    });
    expect(await readStock(id)).toEqual({
      physical: 8,
      reserved: 0,
      available: 8,
    });
  });

  it('desativa produtos com ou sem histórico e permite confirmar retiradas já reservadas', async (): Promise<void> => {
    const id: number = await addProduct('Saltenha', 450, 8);
    const unused: number = await addProduct('Banana real', 450);
    const body: OrderInput = {
      items: [{ productId: id, preparation: 'fried', quantity: 5 }],
    };
    const order: request.Response = await request(server)
      .post('/orders')
      .send(body)
      .expect(201);
    const { id: orderId }: OrderResponse = order.body as OrderResponse;
    await request(server).delete(`/products/${id}`).expect(204);
    await request(server).delete(`/products/${unused}`).expect(204);
    const disabled: request.Response = await request(server)
      .get(`/products/${unused}`)
      .expect(200);
    expect(disabled.body).toMatchObject({ active: false });
    const catalog: request.Response = await request(server)
      .get('/products')
      .expect(200);
    const activeIds: number[] = (catalog.body as ProductResponse[]).map(
      (product: ProductResponse): number => product.id,
    );
    expect(activeIds).not.toContain(id);
    expect(activeIds).not.toContain(unused);
    await request(server).post('/orders').send(body).expect(409);
    await request(server).post(`/orders/${orderId}/pickup/confirm`).expect(200);
    const historical: request.Response = await request(server)
      .get(`/orders/${orderId}`)
      .expect(200);
    expect(historical.body).toMatchObject({
      items: [{ productId: id, productName: 'Saltenha' }],
      pickup: { status: 'confirmed' },
    });
  });
});
