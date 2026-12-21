import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { fixtureSession, fixtureUser, injectTestUser } from './auth-fixture';
import { OrdersController } from '../src/order/orders.controller';
import {
  OrdersService,
  type Order,
  type PickupConfirmation,
} from '../src/order/orders.service';

type Primitive = string | number | null;
type OrderPayload = Record<
  string,
  Primitive | (Record<string, Primitive> | null)[]
>;
const item: { productId: number; preparation: 'fried'; quantity: number } = {
  productId: 1,
  preparation: 'fried',
  quantity: 2,
};
const invalidOrders: [string, OrderPayload][] = [
  ['itens ausentes', {}],
  ['lista de itens vazia', { items: [] }],
  ['lista de itens nula', { items: null }],
  ['item nulo', { items: [null] }],
  ['quantidade ausente', { items: [{ productId: 1, preparation: 'fried' }] }],
  ['quantidade textual', { items: [{ ...item, quantity: '2' }] }],
  ['quantidade zero', { items: [{ ...item, quantity: 0 }] }],
  ['quantidade fracionária', { items: [{ ...item, quantity: 1.5 }] }],
  [
    'quantidade acima do limite',
    { items: [{ ...item, quantity: 2_147_483_648 }] },
  ],
  ['identificador textual no corpo', { items: [{ ...item, productId: '1' }] }],
  [
    'identificador de produto fora do limite',
    { items: [{ ...item, productId: 0 }] },
  ],
  ['preparo inválido', { items: [{ ...item, preparation: 'roasted' }] }],
  ['tamanho informado no item', { items: [{ ...item, size: 'party' }] }],
  ['nome do cliente em branco', { items: [item], customerName: ' ' }],
  ['nome com caractere nulo', { items: [item], customerName: 'Ana\0' }],
  ['data impossível', { items: [item], scheduledAt: '2026-02-31T15:00:00Z' }],
  ['data sem fuso', { items: [item], scheduledAt: '2026-12-10T15:00:00' }],
  ['previsão vazia', { items: [item], scheduledAt: '' }],
  ['total calculado enviado pelo cliente', { items: [item], totalInCents: 1 }],
];

describe('Validação HTTP de pedidos', () => {
  const order: Order = {
    id: 1,
    customerName: null,
    createdAt: new Date('2026-12-10T12:00:00Z'),
    registeredBy: { id: fixtureUser.id, username: fixtureUser.username },
    priceTableId: 1,
    items: [
      {
        productId: 1,
        productName: 'Empada',
        size: 'snack',
        preparation: 'fried',
        quantity: 2,
        unitPriceInCents: 450,
        subtotalInCents: 900,
      },
    ],
    totalInCents: 900,
    pickup: {
      status: 'pending',
      scheduledAt: null,
      confirmedAt: null,
      confirmedBy: null,
    },
  };
  const register = jest
    .fn<Promise<Order>, Parameters<OrdersService['register']>>()
    .mockResolvedValue(order);
  const get = jest
    .fn<Promise<Order>, Parameters<OrdersService['get']>>()
    .mockResolvedValue(order);
  const confirm = jest
    .fn<Promise<PickupConfirmation>, Parameters<OrdersService['confirm']>>()
    .mockResolvedValue({
      ...order,
      pickup: {
        ...order.pickup,
        status: 'confirmed',
        confirmedAt: new Date('2026-12-10T13:00:00Z'),
        confirmedBy: { id: fixtureUser.id, username: fixtureUser.username },
      },
      message: 'Retirada confirmada',
    });
  let app: INestApplication<App>;
  let server: App;

  beforeAll(async (): Promise<void> => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [
        { provide: OrdersService, useValue: { register, get, confirm } },
      ],
    }).compile();
    app = module.createNestApplication<INestApplication<App>>();
    app.use(injectTestUser);
    await app.init();
    server = app.getHttpServer();
  });

  beforeEach((): void => {
    jest.clearAllMocks();
  });

  afterAll(async (): Promise<void> => {
    await app.close();
  });

  it('recusa um preço informado dentro de um item antes de chamar o serviço', async (): Promise<void> => {
    const response: request.Response = await request(server)
      .post('/orders')
      .send({
        items: [
          {
            productId: 1,
            preparation: 'fried',
            quantity: 2,
            unitPriceInCents: 1,
          },
        ],
      })
      .expect(400);
    expect(response.body).toMatchObject({
      message: ['items[0].unitPriceInCents é um campo não permitido.'],
    });
    expect(register).not.toHaveBeenCalled();
  });

  it('recusa um orderId inválido antes de consultar o pedido', async (): Promise<void> => {
    await request(server).get('/orders/0').expect(400);
    expect(get).not.toHaveBeenCalled();
  });

  it.each(invalidOrders)(
    'recusa pedido com %s',
    async (_scenario: string, payload: OrderPayload): Promise<void> => {
      await request(server).post('/orders').send(payload).expect(400);
      expect(register).not.toHaveBeenCalled();
    },
  );

  it('mostra o índice e o campo quando um item posterior é inválido', async (): Promise<void> => {
    const response: request.Response = await request(server)
      .post('/orders')
      .send({ items: [item, { ...item, quantity: 0 }] })
      .expect(400);
    expect(response.body).toMatchObject({
      message: [
        'items[1].quantity: quantity deve ser um inteiro entre 1 e 2147483647.',
      ],
    });
    expect(register).not.toHaveBeenCalled();
  });

  it('normaliza o nome e converte a previsão com fuso em Date, inclusive sem segundos', async (): Promise<void> => {
    const frozen: {
      productId: number;
      preparation: 'frozen';
      quantity: number;
    } = { ...item, preparation: 'frozen' };
    await request(server)
      .post('/orders')
      .send({
        items: [item, frozen],
        customerName: ' Ana ',
        scheduledAt: ' 2026-12-10T15:20-03:00 ',
      })
      .expect(201);
    expect(register).toHaveBeenCalledWith(
      {
        items: [item, frozen],
        customerName: 'Ana',
        scheduledAt: new Date('2026-12-10T18:20:00Z'),
      },
      fixtureSession,
    );
  });

  it.each([{}, { customerName: null, scheduledAt: null }])(
    'entrega campos opcionais omitidos ou nulos como null (%j)',
    async (fields: {
      customerName?: null;
      scheduledAt?: null;
    }): Promise<void> => {
      await request(server)
        .post('/orders')
        .send({ items: [item], ...fields })
        .expect(201);
      expect(register).toHaveBeenCalledWith(
        {
          items: [item],
          customerName: null,
          scheduledAt: null,
        },
        fixtureSession,
      );
    },
  );

  it('encaminha o orderId numérico nas rotas de consulta e confirmação', async (): Promise<void> => {
    await request(server).get('/orders/001').expect(200);
    await request(server).post('/orders/2147483647/pickup/confirm').expect(200);
    expect(get).toHaveBeenCalledWith(1);
    expect(confirm).toHaveBeenCalledWith(2_147_483_647, fixtureSession);
  });

  it.each(['abc', '-1', '1.5', '2147483648'])(
    'recusa confirmação com orderId %s',
    async (id: string): Promise<void> => {
      await request(server).post(`/orders/${id}/pickup/confirm`).expect(400);
      expect(confirm).not.toHaveBeenCalled();
    },
  );
});
