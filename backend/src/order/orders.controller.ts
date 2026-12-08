import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  OrdersService,
  type Order,
  type PickupConfirmation,
} from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  register(@Body() body: unknown): Promise<Order> {
    return this.orders.register(body);
  }

  @Get(':orderId')
  get(@Param('orderId') id: string): Promise<Order> {
    return this.orders.get(id);
  }

  @Post(':orderId/pickup/confirm')
  @HttpCode(200)
  confirm(@Param('orderId') id: string): Promise<PickupConfirmation> {
    return this.orders.confirm(id);
  }
}
