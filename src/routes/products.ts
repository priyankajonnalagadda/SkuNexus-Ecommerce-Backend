import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../middleware/async";
import { authenticate, requireAdmin } from "../middleware/auth";

const router = Router();

router.get("/", asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const search = String(req.query.search || "");
  const where = { isActive: true, ...(search ? { OR: [
    { name: { contains: search, mode: "insensitive" as const } },
    { sku: { contains: search, mode: "insensitive" as const } }
  ] } : {}) };
  const [items, total] = await Promise.all([
    prisma.product.findMany({ where, include: { inventory: true, category: true },
      skip: (page - 1) * limit, take: limit, orderBy: { createdAt: "desc" } }),
    prisma.product.count({ where })
  ]);
  res.json({ success: true, data: items, pagination: { page, limit, total } });
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const product = await prisma.product.findFirst({
    where: { id: req.params.id, isActive: true }, include: { inventory: true, category: true }
  });
  if (!product) throw new AppError(404, "Product not found");
  res.json({ success: true, data: product });
}));

router.post("/", authenticate, requireAdmin, asyncHandler(async (req, res) => {
  const data = z.object({
    sku: z.string().min(2), name: z.string().min(2),
    description: z.string().optional(), price: z.number().positive(),
    initialStock: z.number().int().min(0).default(0), categoryId: z.string().optional()
  }).parse(req.body);
  const product = await prisma.product.create({
    data: {
      sku: data.sku, name: data.name, description: data.description,
      price: data.price, categoryId: data.categoryId,
      inventory: { create: { quantity: data.initialStock } }
    }, include: { inventory: true }
  });
  res.status(201).json({ success: true, data: product });
}));

router.patch("/:id", authenticate, requireAdmin, asyncHandler(async (req, res) => {
  const data = z.object({
    name: z.string().min(2).optional(), description: z.string().nullable().optional(),
    price: z.number().positive().optional(), isActive: z.boolean().optional()
  }).parse(req.body);
  const product = await prisma.product.update({
    where: { id: req.params.id }, data, include: { inventory: true }
  });
  res.json({ success: true, data: product });
}));

export default router;
