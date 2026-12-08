import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { PriceTables } from './price-tables';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ProductsController],
  providers: [ProductsService, PriceTables],
  exports: [ProductsService, PriceTables],
})
export class ProductModule {}
