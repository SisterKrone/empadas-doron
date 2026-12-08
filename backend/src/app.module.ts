import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { Database } from './database';
import { OrdersController } from './orders';
import { ProductsController } from './products';

@Module({
  imports: [],
  controllers: [AppController, ProductsController, OrdersController],
  providers: [
    AppService,
    Database,
    { provide: Pool, useFactory: (): Pool => new Pool() },
  ],
})
export class AppModule {}
