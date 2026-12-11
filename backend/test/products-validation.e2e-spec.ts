import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { productIdParamSchema } from '../src/product/dto/product-id-param.dto';
import { ProductsController } from '../src/product/products.controller';
import { ProductsService, type Product } from '../src/product/products.service';
import type { ProductionEntry } from '../src/product/stock';

type BodyCase = [string, Record<string, string | number | boolean | null>];

const invalidCreate: BodyCase[] = [
  ['nome ausente', { priceInCents: 450 }],
  ['preço ausente', { name: 'Empada' }],
  ['nome numérico', { name: 42, priceInCents: 450 }],
  ['nome nulo', { name: null, priceInCents: 450 }],
  ['nome em branco', { name: '   ', priceInCents: 450 }],
  ['nome com caractere nulo', { name: 'Empada\0', priceInCents: 450 }],
  ['preço textual', { name: 'Empada', priceInCents: '450' }],
  ['preço nulo', { name: 'Empada', priceInCents: null }],
  ['preço negativo', { name: 'Empada', priceInCents: -1 }],
  ['preço fracionário', { name: 'Empada', priceInCents: 1.2 }],
  ['preço acima do limite', { name: 'Empada', priceInCents: 2_147_483_648 }],
];

const invalidUpdate: BodyCase[] = [
  ['campo extra', { name: 'Empada', active: false }],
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
    active: true,
    priceInCents: 450,
    stock: { physical: 0, reserved: 0, available: 0 },
  };
  const create = jest
    .fn<Promise<Product>, Parameters<ProductsService['create']>>()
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
    });
  let app: INestApplication<App>;
  let server: App;

  beforeAll(async (): Promise<void> => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        {
          provide: ProductsService,
          useValue: { create, update, get, produce },
        },
      ],
    }).compile();
    app = module.createNestApplication<INestApplication<App>>();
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
      .send({ name: 'Empada de frango', priceInCents: 450, stock: 4 })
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
      .send({ name: null, priceInCents: -1, active: false })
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
      .send({ name: ` ${name} `, priceInCents: 0 })
      .expect(201);
    expect(create).toHaveBeenCalledWith({ name, priceInCents: 0 });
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
    expect(update).toHaveBeenCalledWith(1, { priceInCents: 0 });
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
    expect(produce).toHaveBeenCalledWith(1, { quantity: 8 });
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
