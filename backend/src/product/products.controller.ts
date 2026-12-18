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
  create(
    @Body(new ZodValidationPipe(createProductSchema)) dto: CreateProductDto,
  ): Promise<Product> {
    return this.products.create(dto);
  }

  @Post('batch')
  createBatch(
    @Body(new ZodValidationPipe(createProductsBatchSchema))
    dto: CreateProductsBatchDto,
  ): Promise<Product[]> {
    return this.products.createBatch(dto);
  }

  @Get()
  list(
    @Query(new ZodValidationPipe(listProductsSchema)) query: ListProductsDto,
  ): Promise<Product[]> {
    return this.products.list(query);
  }

  @Patch(':productId/reactivate')
  reactivate(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
  ): Promise<Product> {
    return this.products.reactivate(params.productId);
  }

  @Get(':productId')
  get(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
  ): Promise<Product> {
    return this.products.get(params.productId);
  }

  @Patch(':productId')
  update(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
    @Body(new ZodValidationPipe(updateProductSchema)) dto: UpdateProductDto,
  ): Promise<Product> {
    return this.products.update(params.productId, dto);
  }

  @Delete(':productId')
  @HttpCode(204)
  remove(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
  ): Promise<void> {
    return this.products.remove(params.productId);
  }

  @Post(':productId/production-entries')
  produce(
    @Param(new ZodValidationPipe(productIdParamSchema))
    params: ProductIdParamDto,
    @Body(new ZodValidationPipe(createProductionEntrySchema))
    dto: CreateProductionEntryDto,
  ): Promise<ProductionEntry> {
    return this.products.produce(params.productId, dto);
  }
}
