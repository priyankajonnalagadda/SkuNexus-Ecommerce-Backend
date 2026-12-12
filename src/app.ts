
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import * as authModule from "./routes/auth";
import * as productModule from "./routes/products";
import * as cartModule from "./routes/cart";
import * as orderModule from "./routes/orders";
import * as paymentModule from "./routes/payments";
import * as adminModule from "./routes/admin";

const app = express();

// Support Vercel reverse proxy
app.set("trust proxy", 1);

// Resolve either default or named router exports
function getRouter(module: any, exportName: string) {
  const router =
    module.default ??
    module[exportName] ??
    module.router;

  if (!router) {
    throw new Error(`Router export not found: ${exportName}`);
  }

  return router;
}

const authRoutes = getRouter(authModule, "authRoutes");
const productRoutes = getRouter(productModule, "productRoutes");
const cartRoutes = getRouter(cartModule, "cartRoutes");
const orderRoutes = getRouter(orderModule, "orderRoutes");
const paymentRoutes = getRouter(paymentModule, "paymentRoutes");
const adminRoutes = getRouter(adminModule, "adminRoutes");

// Security middleware
app.use(helmet());

app.use(
  cors({
    origin: process.env.CORS_ORIGIN?.split(",") ?? true,
  })
);

app.use(express.json({ limit: "1mb" }));

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// Health check
app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "SkuNexus API",
    status: "healthy",
  });
});

// API routes
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/products", productRoutes);
app.use("/api/v1/cart", cartRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/admin", adminRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// Global error handler
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("API Error:", err);

  res.status(err.statusCode || 500).json({
    success: false,
    message:
      process.env.NODE_ENV === "production"
        ? "Internal server error"
        : err.message || "Internal server error",
  });
});

export default app;
