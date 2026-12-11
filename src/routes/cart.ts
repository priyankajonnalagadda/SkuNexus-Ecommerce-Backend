
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../middleware/async";
import { AuthRequest, authenticate } from "../middleware/auth";

const router = Router();

router.use(authenticate);

// GET: View cart
router.get("/", asyncHandler(async (req: AuthRequest, res) => {
  const cart = await prisma.cart.findUnique({
    where: { userId: req.user!.id },
    include: {
      items: {
        include: {
          product: {
            include: { inventory: true }
          }
        }
      }
    }
  });

  res.json({ success: true, data: cart });
}));

// POST: Add item to cart
router.post("/items", asyncHandler(async (req: AuthRequest, res) => {
  const { productId, quantity } = z.object({
    productId: z.string().min(1),
    quantity: z.number().int().min(1).max(99)
  }).parse(req.body);

  const product = await prisma.product.findFirst({
    where: { id: productId, isActive: true },
    include: { inventory: true }
  });

  if (!product) {
    throw new AppError(404, "Product not found");
  }

  if (
    !product.inventory ||
    product.inventory.quantity - product.inventory.reserved < quantity
  ) {
    throw new AppError(409, "Insufficient stock");
  }

  const cart = await prisma.cart.upsert({
    where: { userId: req.user!.id },
    create: { userId: req.user!.id },
    update: {}
  });

  const item = await prisma.cartItem.upsert({
    where: {
      cartId_productId: {
        cartId: cart.id,
        productId
      }
    },
    create: { cartId: cart.id, productId, quantity },
    update: { quantity }
  });

  res.status(201).json({ success: true, data: item });
}));

// PATCH: Update cart item quantity
router.patch("/items/:itemId", asyncHandler(async (req: AuthRequest, res) => {
  const { quantity } = z.object({
    quantity: z.number().int().min(1).max(99)
  }).parse(req.body);

  const cart = await prisma.cart.findUnique({
    where: { userId: req.user!.id }
  });

  if (!cart) {
    throw new AppError(404, "Cart not found");
  }

  const item = await prisma.cartItem.findFirst({
    where: {
      id: req.params.itemId,
      cartId: cart.id
    },
    include: {
      product: { include: { inventory: true } }
    }
  });

  if (!item) {
    throw new AppError(404, "Cart item not found");
  }

  const inventory = item.product.inventory;

  if (
    !inventory ||
    inventory.quantity - inventory.reserved < quantity
  ) {
    throw new AppError(409, "Insufficient stock");
  }

  const updatedItem = await prisma.cartItem.update({
    where: { id: item.id },
    data: { quantity }
  });

  res.json({
    success: true,
    message: "Cart quantity updated successfully",
    data: updatedItem
  });
}));

// DELETE: Remove item from cart
router.delete("/items/:itemId", asyncHandler(async (req: AuthRequest, res) => {
  const cart = await prisma.cart.findUnique({
    where: { userId: req.user!.id }
  });

  if (!cart) {
    throw new AppError(404, "Cart not found");
  }

  const item = await prisma.cartItem.findFirst({
    where: {
      id: req.params.itemId,
      cartId: cart.id
    }
  });

  if (!item) {
    throw new AppError(404, "Cart item not found");
  }

  await prisma.cartItem.delete({
    where: { id: item.id }
  });

  res.json({
    success: true,
    message: "Item removed successfully"
  });
}));

export default router;
