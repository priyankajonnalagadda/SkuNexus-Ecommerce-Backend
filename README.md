# SkuNexus — E-commerce Order & Inventory Backend

A TypeScript REST API for product catalog, inventory, customer accounts, carts, checkout, order tracking, mock payments, and admin reporting.

## Requirements

- Node.js 20+
- npm
- Docker Desktop (recommended) or PostgreSQL 14+
- Git (optional)

## 1. Install

```bash
npm install
```

## 2. Configure environment

Copy `.env.example` to `.env`. On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Change `JWT_SECRET` to a random value of at least 32 characters. Keep `.env` private; never commit it.

## 3. Start PostgreSQL

```bash
docker compose up -d
```

The compose file exposes PostgreSQL on port 5432 with the local development database credentials already reflected in `.env.example`.

## 4. Create database tables and generate Prisma client

```bash
npx prisma migrate dev --name init
npx prisma generate
```

## 5. Run the API

```bash
npm run dev
```

Health check: `GET http://localhost:4000/health`

## API overview

Base URL: `http://localhost:4000/api/v1`

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | Public | Register customer |
| POST | `/auth/login` | Public | Login |
| GET | `/products` | Public | List/search products |
| GET | `/products/:id` | Public | Product details |
| POST | `/products` | Admin | Create product |
| PATCH | `/products/:id` | Admin | Update product |
| GET | `/cart` | Customer | View cart |
| POST | `/cart/items` | Customer | Add/update cart item |
| DELETE | `/cart/items/:itemId` | Customer | Remove cart item |
| POST | `/orders/checkout` | Customer | Place order |
| GET | `/orders` | Customer/Admin | List own/all orders |
| GET | `/orders/:id` | Customer/Admin | Order details |
| PATCH | `/orders/:id/status` | Admin | Update order status |
| POST | `/payments/:orderId/mock-confirm` | Customer | Simulate sandbox payment |
| PATCH | `/admin/inventory/:productId` | Admin | Adjust stock |
| GET | `/admin/reports/sales` | Admin | Sales summary |

Authenticated requests use:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

## Quick test flow

### Register a customer

```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "name": "Test Customer",
  "email": "customer@example.com",
  "password": "StrongPass123"
}
```

Save the returned token.

### Create an admin

Register normally, then promote the user directly in the development database:

```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = 'customer@example.com';
```

Log in again to receive a token containing the ADMIN role. Do not expose public admin registration in production.

### Create a product (admin token)

```http
POST /api/v1/products
Authorization: Bearer ADMIN_TOKEN
Content-Type: application/json

{
  "sku": "SKU-1001",
  "name": "Wireless Mouse",
  "description": "2.4GHz wireless mouse",
  "price": 799.00,
  "initialStock": 25
}
```

### Add to cart (customer token)

```http
POST /api/v1/cart/items
Authorization: Bearer CUSTOMER_TOKEN
Content-Type: application/json

{
  "productId": "PRODUCT_ID_FROM_CREATE_RESPONSE",
  "quantity": 2
}
```

### Checkout

```http
POST /api/v1/orders/checkout
Authorization: Bearer CUSTOMER_TOKEN
Content-Type: application/json

{
  "shippingAddress": "Flat 101, Example Street, Hyderabad, Telangana"
}
```

Checkout creates an order and pending mock payment while decrementing stock inside a database transaction.

### Simulate successful payment

```http
POST /api/v1/payments/ORDER_ID/mock-confirm
Authorization: Bearer CUSTOMER_TOKEN
Content-Type: application/json

{
  "outcome": "success"
}
```

Use `"failure"` to simulate failure; the reserved stock is restored.

## Important implementation notes

- Checkout uses a Prisma serializable transaction and a conditional stock decrement to reduce overselling risk. A production client should retry serialization conflicts.
- Payment confirmation is deliberately a mock sandbox endpoint. It is not a real payment gateway and must not be used to collect real money. A production integration needs provider-side signature verification, idempotency, and webhook reconciliation.
- Redis is intentionally left for the next extension (cache and BullMQ jobs) rather than included as an unused dependency. Add it when implementing product caching, inventory alerts, and asynchronous order notifications.
- This starter has no automated test suite yet. Run `npm run typecheck` and test the documented API flow after configuring PostgreSQL.
- Add address validation, tax/shipping calculations, audit logs, pagination for order history, and stronger state-transition rules before production use.

## Useful commands

```bash
npm run typecheck
npm run build
npx prisma studio
docker compose down
```
