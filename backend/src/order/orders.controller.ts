import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentSession, type SessionIdentity } from '../auth/access';
import { ZodValidationPipe } from '../zod-validation.pipe';
import { createOrderSchema, type CreateOrderDto } from './dto/create-order.dto';
import {
  orderIdParamSchema,
  type OrderIdParamDto,
} from './dto/order-id-param.dto';
import {
  OrdersService,
  type Order,
  type PendingPickup,
  type PickupConfirmation,
} from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  register(
    @Body(new ZodValidationPipe(createOrderSchema)) dto: CreateOrderDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<Order> {
    return this.orders.register(dto, session);
  }

  @Get('pickups/pending')
  listPendingPickups(): Promise<PendingPickup[]> {
    return this.orders.listPendingPickups();
  }

  @Get(':orderId')
  get(
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: OrderIdParamDto,
  ): Promise<Order> {
    return this.orders.get(params.orderId);
  }

  @Post(':orderId/pickup/confirm')
  @HttpCode(200)
  confirm(
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: OrderIdParamDto,
    @CurrentSession() session: SessionIdentity,
  ): Promise<PickupConfirmation> {
    return this.orders.confirm(params.orderId, session);
  }
}
