
import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../middleware/async";
import { authenticate, requireAdmin } from "../middleware/auth";

const router = Router();

// All routes require authentication and ADMIN role
router.use(authenticate, requireAdmin);

// UPDATE INVENTORY
router.patch(
  "/inventory/:productId",
  asyncHandler(async (req, res) => {
    const { adjustment } = z.object({
      adjustment: z.number().int().min(-100000).max(100000)
    }).parse(req.body);

    const productId = z.string().min(1).parse(req.params.productId);

    const inventory = await prisma.$transaction(async (tx) => {
      const current = await tx.inventory.findUnique({
        where: { productId }
      });

      if (!current) {
        throw new AppError(404, "Inventory record not found");
      }

      if (current.quantity + adjustment < current.reserved) {
        throw new AppError(
          409,
          "Stock adjustment cannot reduce available stock below reserved quantity"
        );
      }

      return tx.inventory.update({
        where: { productId },
        data: {
          quantity: { increment: adjustment }
        }
      });
    });

    res.json({
      success: true,
      message: "Inventory updated successfully",
      data: inventory
    });
  })
);

// SALES REPORT
router.get(
  "/reports/sales",
  asyncHandler(async (_req, res) => {
    const [
      totalOrders,
      activeProducts,
      lowStockProducts,
      paidSales
    ] = await Promise.all([
      prisma.order.count(),

      prisma.product.count({
        where: { isActive: true }
      }),

      prisma.inventory.count({
        where: {
          quantity: { lte: 5 }
        }
      }),

      prisma.order.aggregate({
        where: {
          status: {
            in: ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"]
          }
        },
        _sum: {
          total: true
        }
      })
    ]);

    res.json({
      success: true,
      data: {
        totalOrders,
        activeProducts,
        lowStockProducts,
        paidSalesTotal: paidSales._sum.total?.toString() ?? "0.00"
      }
    });
  })
);

export default router;
