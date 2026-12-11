import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../middleware/async";
import { AuthRequest, authenticate } from "../middleware/auth";

const router = Router();
router.use(authenticate);

// Mock sandbox: use { outcome: "success" } or { outcome: "failure" }.
// Replace this route with a verified provider webhook before accepting real payments.
router.post("/:orderId/mock-confirm", asyncHandler(async (req: AuthRequest, res) => {
  if (process.env.PAYMENT_MODE !== "mock") throw new AppError(403, "Mock payments are disabled");
  const { outcome } = z.object({ outcome: z.enum(["success", "failure"]) }).parse(req.body);
  const order = await prisma.order.findFirst({
    where: { id: req.params.orderId, userId: req.user!.id },
    include: { payment: true }
  });
  if (!order || !order.payment) throw new AppError(404, "Order or payment not found");
  if (order.payment.status !== "PENDING") throw new AppError(409, "Payment already processed");

  const result = await prisma.$transaction(async tx => {
    const payment = await tx.payment.update({
      where: { orderId: order.id },
      data: { status: outcome === "success" ? "SUCCEEDED" : "FAILED", providerRef: `mock_${Date.now()}` }
    });
    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: { status: outcome === "success" ? "PAID" : "CANCELLED" }
    });
    if (outcome === "failure") {
      for (const item of await tx.orderItem.findMany({ where: { orderId: order.id } })) {
        await tx.inventory.update({
          where: { productId: item.productId }, data: { quantity: { increment: item.quantity } }
        });
      }
    }
    return { payment, order: updatedOrder };
  });
  res.json({ success: true, data: result });
}));

export default router;
