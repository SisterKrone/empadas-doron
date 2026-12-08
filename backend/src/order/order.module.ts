import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ProductModule } from '../product/product.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [DatabaseModule, ProductModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrderModule {}
