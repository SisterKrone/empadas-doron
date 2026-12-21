import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { fixtureSession, fixtureUser, injectTestUser } from './auth-fixture';
import { productIdParamSchema } from '../src/product/dto/product-id-param.dto';
import { ProductsController } from '../src/product/products.controller';
import { ProductsService, type Product } from '../src/product/products.service';
import type { ProductionEntry } from '../src/product/stock';

type BodyCase = [string, Record<string, string | number | boolean | null>];

const invalidCreate: BodyCase[] = [
  ['nome ausente', { size: 'party', priceInCents: 450 }],
  ['preço ausente', { name: 'Empada', size: 'party' }],
  ['nome numérico', { name: 42, size: 'party', priceInCents: 450 }],
  ['nome nulo', { name: null, size: 'party', priceInCents: 450 }],
  ['nome em branco', { name: '   ', size: 'party', priceInCents: 450 }],
  [
    'nome com caractere nulo',
    { name: 'Empada\0', size: 'party', priceInCents: 450 },
  ],
  ['preço textual', { name: 'Empada', size: 'party', priceInCents: '450' }],
  ['preço nulo', { name: 'Empada', size: 'party', priceInCents: null }],
  ['preço negativo', { name: 'Empada', size: 'party', priceInCents: -1 }],
  ['preço fracionário', { name: 'Empada', size: 'party', priceInCents: 1.2 }],
  [
    'preço acima do limite',
    { name: 'Empada', size: 'party', priceInCents: 2_147_483_648 },
  ],
  ['tamanho inválido', { name: 'Empada', size: 'large', priceInCents: 450 }],
  ['tamanho nulo', { name: 'Empada', size: null, priceInCents: 450 }],
];

type BatchBodyCase = [string, Record<string, unknown>];

const invalidBatch: BatchBodyCase[] = [
  ['tamanhos ausentes', { name: 'Empada' }],
  ['lista vazia', { name: 'Empada', variants: [] }],
  [
    'mais de dois tamanhos',
    {
      name: 'Empada',
      variants: [
        { size: 'party', priceInCents: 100 },
        { size: 'snack', priceInCents: 500 },
        { size: 'party', priceInCents: 300 },
      ],
    },
  ],
  [
    'tamanhos iguais',
    {
      name: 'Empada',
      variants: [
        { size: 'party', priceInCents: 100 },
        { size: 'party', priceInCents: 500 },
      ],
    },
  ],
  [
    'tamanho inválido em um item',
    { name: 'Empada', variants: [{ size: 'large', priceInCents: 100 }] },
  ],
  [
    'preço inválido em um item',
    { name: 'Empada', variants: [{ size: 'snack', priceInCents: -1 }] },
  ],
  [
    'campo extra em um item',
    {
      name: 'Empada',
      variants: [{ size: 'party', priceInCents: 100, stock: 8 }],
    },
  ],
];

const invalidUpdate: BodyCase[] = [
  ['campo extra', { name: 'Empada', active: false }],
  ['alteração do tamanho', { name: 'Empada', size: 'party' }],
  ['nome textual vazio', { name: ' ' }],
  ['nome nulo', { name: null }],
  ['preço nulo', { priceInCents: null }],
  ['preço textual', { priceInCents: '450' }],
  ['preço fora do limite', { priceInCents: 2_147_483_648 }],
];

const invalidProduction: BodyCase[] = [
  ['quantidade ausente', {}],
  ['quantidade nula', { quantity: null }],
  ['quantidade vazia', { quantity: '' }],
  ['quantidade fracionária', { quantity: 1.5 }],
  ['quantidade zero', { quantity: 0 }],
  ['quantidade acima do limite', { quantity: 2_147_483_648 }],
  ['campo extra', { quantity: 8, productId: 1 }],
];

describe('Validação HTTP de produtos', () => {
  const product: Product = {
    id: 1,
    name: 'Empada de frango',
    size: 'party',
    active: true,
    priceInCents: 450,
    stock: { physical: 0, reserved: 0, available: 0 },
  };
  const create = jest
    .fn<Promise<Product>, Parameters<ProductsService['create']>>()
    .mockResolvedValue(product);
  const createBatch = jest
    .fn<Promise<Product[]>, Parameters<ProductsService['createBatch']>>()
    .mockResolvedValue([product]);
  const list = jest
    .fn<Promise<Product[]>, Parameters<ProductsService['list']>>()
    .mockResolvedValue([product]);
  const reactivate = jest
    .fn<Promise<Product>, Parameters<ProductsService['reactivate']>>()
    .mockResolvedValue(product);
  const update = jest
    .fn<Promise<Product>, Parameters<ProductsService['update']>>()
    .mockResolvedValue(product);
  const get = jest
    .fn<Promise<Product>, Parameters<ProductsService['get']>>()
    .mockResolvedValue(product);
  const produce = jest
    .fn<Promise<ProductionEntry>, Parameters<ProductsService['produce']>>()
    .mockResolvedValue({
      id: 1,
      productId: 1,
      quantity: 8,
      occurredAt: new Date('2026-12-10T12:00:00Z'),
      performedBy: { id: fixtureUser.id, username: fixtureUser.username },
    });
  let app: INestApplication<App>;
  let server: App;

  beforeAll(async (): Promise<void> => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        {
          provide: ProductsService,
          useValue: {
            create,
            createBatch,
            list,
            reactivate,
            update,
            get,
            produce,
          },
        },
      ],
    }).compile();
    app = module.createNestApplication<INestApplication<App>>();
    app.use(injectTestUser);
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async (): Promise<void> => {
    await app.close();
  });

  beforeEach((): void => {
    jest.clearAllMocks();
  });

  it('rejeita um campo de estoque enviado no cadastro antes de chamar o serviço', async (): Promise<void> => {
    await request(server)
      .post('/products')
      .send({
        name: 'Empada de frango',
        size: 'party',
        priceInCents: 450,
        stock: 4,
      })
      .expect(400)
      .expect(({ body }: request.Response): void => {
        expect(body).toMatchObject({
          message: ['stock é um campo não permitido.'],
        });
      });
    expect(create).not.toHaveBeenCalled();
  });

  it('recusa a atualização vazia antes de chamar o serviço', async (): Promise<void> => {
    await request(server).patch('/products/1').send({}).expect(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('recusa cadastro de produto sem tamanho', async (): Promise<void> => {
    await request(server)
      .post('/products')
      .send({ name: 'Empada', priceInCents: 450 })
      .expect(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('recusa quantidade textual na entrada de produção antes de chamar o serviço', async (): Promise<void> => {
    await request(server)
      .post('/products/1/production-entries')
      .send({ quantity: '8' })
      .expect(400);
    expect(produce).not.toHaveBeenCalled();
  });

  it.each(invalidCreate)(
    'recusa cadastro com %s',
    async (_scenario: string, payload: BodyCase[1]): Promise<void> => {
      await request(server).post('/products').send(payload).expect(400);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it('informa os erros de todos os campos inválidos no mesmo 400', async (): Promise<void> => {
    const response: request.Response = await request(server)
      .post('/products')
      .send({ name: null, size: 'party', priceInCents: -1, active: false })
      .expect(400);
    const body: { message: string[] } = response.body as { message: string[] };
    expect(body.message).toEqual(
      expect.arrayContaining([
        'name deve ser um texto preenchido.',
        'priceInCents deve ser um inteiro entre 0 e 2147483647.',
        'active é um campo não permitido.',
      ]),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('aplica trim sem impor teto ao nome e aceita preço zero em centavos', async (): Promise<void> => {
    const name: string = 'Empada '.repeat(80).trim();
    await request(server)
      .post('/products')
      .send({ name: ` ${name} `, size: 'party', priceInCents: 0 })
      .expect(201);
    expect(create).toHaveBeenCalledWith(
      {
        name,
        size: 'party',
        priceInCents: 0,
      },
      fixtureSession,
    );
  });

  it.each(invalidBatch)(
    'recusa cadastro conjunto com %s',
    async (_scenario: string, payload: BatchBodyCase[1]): Promise<void> => {
      await request(server).post('/products/batch').send(payload).expect(400);
      expect(createBatch).not.toHaveBeenCalled();
    },
  );

  it('encaminha os dois tamanhos com preços independentes ao serviço', async (): Promise<void> => {
    const variants: { size: 'party' | 'snack'; priceInCents: number }[] = [
      { size: 'party', priceInCents: 100 },
      { size: 'snack', priceInCents: 600 },
    ];
    await request(server)
      .post('/products/batch')
      .send({ name: ' Empada ', variants })
      .expect(201);
    expect(createBatch).toHaveBeenCalledWith(
      { name: 'Empada', variants },
      fixtureSession,
    );
  });

  it('aceita cadastro de apenas um tamanho pela rota de cadastro conjunto', async (): Promise<void> => {
    const variants: { size: 'snack'; priceInCents: number }[] = [
      { size: 'snack', priceInCents: 500 },
    ];
    await request(server)
      .post('/products/batch')
      .send({ name: 'Empada', variants })
      .expect(201);
    expect(createBatch).toHaveBeenCalledWith(
      { name: 'Empada', variants },
      fixtureSession,
    );
  });

  it.each([
    ['/products', false],
    ['/products?includeInactive=false', false],
    ['/products?includeInactive=true', true],
  ])(
    'lista os produtos de acordo com %s',
    async (path: string, includeInactive: boolean): Promise<void> => {
      await request(server).get(path).expect(200);
      expect(list).toHaveBeenCalledWith({ includeInactive });
    },
  );

  it.each([
    '/products?includeInactive=1',
    '/products?includeInactive=true&includeInactive=false',
    '/products?extra=true',
  ])('rejeita a consulta inválida %s', async (path: string): Promise<void> => {
    await request(server).get(path).expect(400);
    expect(list).not.toHaveBeenCalled();
  });

  it('encaminha o ID validado para reativar o produto original', async (): Promise<void> => {
    await request(server).patch('/products/001/reactivate').expect(200);
    expect(reactivate).toHaveBeenCalledWith(1, fixtureSession);
  });

  it('rejeita ID inválido na reativação antes de chamar o serviço', async (): Promise<void> => {
    await request(server).patch('/products/0/reactivate').expect(400);
    expect(reactivate).not.toHaveBeenCalled();
  });

  it.each(invalidUpdate)(
    'recusa edição com %s',
    async (_scenario: string, payload: BodyCase[1]): Promise<void> => {
      await request(server).patch('/products/1').send(payload).expect(400);
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('aceita editar apenas o preço e converte o productId da rota', async (): Promise<void> => {
    await request(server)
      .patch('/products/001')
      .send({ priceInCents: 0 })
      .expect(200);
    expect(update).toHaveBeenCalledWith(1, { priceInCents: 0 }, fixtureSession);
  });

  it.each(invalidProduction)(
    'recusa entrada de produção com %s',
    async (_scenario: string, payload: BodyCase[1]): Promise<void> => {
      await request(server)
        .post('/products/1/production-entries')
        .send(payload)
        .expect(400);
      expect(produce).not.toHaveBeenCalled();
    },
  );

  it('encaminha ao serviço o ID e a quantidade validados', async (): Promise<void> => {
    await request(server)
      .post('/products/1/production-entries')
      .send({ quantity: 8 })
      .expect(201);
    expect(produce).toHaveBeenCalledWith(1, { quantity: 8 }, fixtureSession);
  });

  it.each(['0', '-1', '1.5', 'abc', '2147483648', '%20'])(
    'recusa o productId %s na URL',
    async (id: string): Promise<void> => {
      await request(server).get(`/products/${id}`).expect(400);
      expect(get).not.toHaveBeenCalled();
    },
  );

  it('aceita o maior productId permitido e entrega um número ao serviço', async (): Promise<void> => {
    await request(server).get('/products/2147483647').expect(200);
    expect(get).toHaveBeenCalledWith(2_147_483_647);
  });

  it('recusa parâmetros ausentes, extras, nulos e de tipo errado no DTO', (): void => {
    expect(productIdParamSchema.safeParse({}).success).toBe(false);
    expect(
      productIdParamSchema.safeParse({ productId: '1', extra: 'a' }).success,
    ).toBe(false);
    expect(productIdParamSchema.safeParse({ productId: null }).success).toBe(
      false,
    );
    expect(productIdParamSchema.safeParse({ productId: 1 }).success).toBe(
      false,
    );
  });
});
