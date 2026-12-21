import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ZodValidationPipe } from '../zod-validation.pipe';
import {
  CurrentSession,
  ManagerOnly,
  type SessionIdentity,
} from '../auth/access';
import {
  createProductionEntrySchema,
  type CreateProductionEntryDto,
} from './dto/create-production-entry.dto';
import {
  createProductSchema,
  type CreateProductDto,
} from './dto/create-product.dto';
import {
  createProductsBatchSchema,
  type CreateProductsBatchDto,
} from './dto/create-products-batch.dto';
import {
  listProductsSchema,
  type ListProductsDto,
} from './dto/list-products.dto';
import {
  productIdParamSchema,
  type ProductIdParamDto,
} from './dto/product-id-param.dto';
import {
  updateProductSchema,
  type UpdateProductDto,
} from './dto/update-product.dto';
import { ProductsService, type Product } from './products.service';
import type { ProductionEntry } from './stock';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Post()
  @ManagerOnly()
  create(
    @Body(new ZodValidationPipe(createProductSchema)) dto: CreateProductDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<Product> {
    return this.products.create(dto, session);
  }

  @Post('batch')
  @ManagerOnly()
  createBatch(
    @Body(new ZodValidationPipe(createProductsBatchSchema))
    dto: CreateProductsBatchDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<Product[]> {
    return this.products.createBatch(dto, session);
  }

  @Get()
  list(
    @Query(new ZodValidationPipe(listProductsSchema)) query: ListProductsDto,
  ): Promise<Product[]> {
    return this.products.list(query);
  }

  @Patch(':productId/reactivate')
  @ManagerOnly()
  reactivate(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<Product> {
    return this.products.reactivate(params.productId, session);
  }

  @Get(':productId')
  get(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
  ): Promise<Product> {
    return this.products.get(params.productId);
  }

  @Patch(':productId')
  @ManagerOnly()
  update(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
    @Body(new ZodValidationPipe(updateProductSchema)) dto: UpdateProductDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<Product> {
    return this.products.update(params.productId, dto, session);
  }

  @Delete(':productId')
  @ManagerOnly()
  @HttpCode(204)
  remove(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<void> {
    return this.products.remove(params.productId, session);
  }

  @Post(':productId/production-entries')
  produce(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
    @Body(new ZodValidationPipe(createProductionEntrySchema))
    dto: CreateProductionEntryDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<ProductionEntry> {
    return this.products.produce(params.productId, dto, session);
  }

  @Get(':productId/production-entries')
  listProduction(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
  ): Promise<ProductionEntry[]> {
    return this.products.listProduction(params.productId);
  }
}
