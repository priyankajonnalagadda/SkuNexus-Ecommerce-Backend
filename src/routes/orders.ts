import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../middleware/async";
import { AuthRequest, authenticate, requireAdmin } from "../middleware/auth";

const router = Router();
router.use(authenticate);

router.post("/checkout", asyncHandler(async (req: AuthRequest, res) => {
  const { shippingAddress } = z.object({ shippingAddress: z.string().min(8).max(500) }).parse(req.body);
  const order = await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.findUnique({
      where: { userId: req.user!.id },
      include: { items: { include: { product: { include: { inventory: true } } } } }
    });
    if (!cart || cart.items.length === 0) throw new AppError(400, "Your cart is empty");

    let subtotal = new Prisma.Decimal(0);
    for (const item of cart.items) {
      const inventory = await tx.inventory.findUnique({ where: { productId: item.productId } });
      if (!item.product.isActive || !inventory || inventory.quantity - inventory.reserved < item.quantity) {
        throw new AppError(409, `Insufficient stock for ${item.product.name}`);
      }
      const reserved = await tx.inventory.updateMany({
        where: { productId: item.productId, quantity: { gte: item.quantity } },
        data: { quantity: { decrement: item.quantity } }
      });
      if (reserved.count !== 1) throw new AppError(409, `Stock changed for ${item.product.name}; retry checkout`);
      subtotal = subtotal.add(item.product.price.mul(item.quantity));
    }

    const created = await tx.order.create({
      data: {
        userId: req.user!.id, subtotal, total: subtotal, shippingAddress,
        items: { create: cart.items.map(i => ({
          productId: i.productId, quantity: i.quantity, unitPrice: i.product.price
        })) },
        payment: { create: { amount: subtotal, provider: "MOCK" } }
      },
      include: { items: { include: { product: true } }, payment: true }
    });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.status(201).json({ success: true, data: order });
}));

router.get("/", asyncHandler(async (req: AuthRequest, res) => {
  const where = req.user!.role === "ADMIN" ? {} : { userId: req.user!.id };
  const orders = await prisma.order.findMany({
    where, include: { items: { include: { product: true } }, payment: true },
    orderBy: { createdAt: "desc" }
  });
  res.json({ success: true, data: orders });
}));

router.get("/:id", asyncHandler(async (req: AuthRequest, res) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...(req.user!.role === "ADMIN" ? {} : { userId: req.user!.id }) },
    include: { items: { include: { product: true } }, payment: true }
  });
  if (!order) throw new AppError(404, "Order not found");
  res.json({ success: true, data: order });
}));

router.patch("/:id/status", requireAdmin, asyncHandler(async (req, res) => {
  const { status } = z.object({
    status: z.enum(["PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"])
  }).parse(req.body);
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) throw new AppError(404, "Order not found");
  if (["DELIVERED", "CANCELLED", "REFUNDED"].includes(order.status)) {
    throw new AppError(409, "This order can no longer be updated");
  }
  const updated = await prisma.order.update({ where: { id: order.id }, data: { status } });
  res.json({ success: true, data: updated });
}));

export default router;
