# 07 — Store, payments and customers

[Index](../../README.md) · [Português](../pt-BR/07-loja-e-pagamentos.md) · Previous: [Repositories and updates](06-repositories-and-updates.md) · [Technical reference](05-technical-reference.md)

> This is the specification for the expanded MVP. Each site can be a simple institutional page, a **simple checkout** or a **full store**, with the payment provider and customer mode freely chosen in the backoffice.

## 1. Overview

The Factory is no longer only a site publisher: each site can sell products or services with no new deploy and no repository of its own. Store data, customers, orders and payment configuration live in the Worker's SQLite database, isolated per site (`site_id`).

Three decisions are made in the backoffice, per site:

| Decision | Values | Where |
|---|---|---|
| Selling | off, **simple checkout** or **full store** | Site → Store and payments |
| Who can buy | **guest only**, **optional account** or **required account** | Site → Store and payments |
| How to receive | chosen provider + credentials + environment (test/production) | Site → Store and payments |

### 1.1 Free and independent options

Choices are **free and combinable**, never a closed combination:

- **Simple checkout with required account**, **full store for guests only**, **simple checkout with optional account**, or any other combination can exist.
- Each site chooses its own selling mode, customer mode, provider, environment and credentials; one site does not affect another.
- Any option can be **changed later in the backoffice** without recreating the site or losing products, customers or orders: switching from simple to full keeps the catalog and orders; going back to simple only hides cart/shipping; changing the customer mode applies to the next checkouts and does not delete past orders.
- The provider can be swapped for another installed adapter; past orders keep the provider used at the time and remain viewable.
- Administrators also freely choose their sign-in methods: they can have **password, Google or both**, and can set, change or remove the password and link Google whenever both are available.
- Initial defaults (simple checkout, guest only, selling disabled) are convenience suggestions only: the administrator can change everything at any time.
- New providers can be added to the catalog and installed on demand without changing core rules.

![Store and payment flow](../diagrams/store-payment-flow.svg)

## 2. Selling modes

| Capability | Simple checkout | Full store |
|---|---|---|
| Product/service catalog | Yes | Yes |
| Direct “Buy” button (no cart) | Yes | — |
| Cart with multiple items and quantities | No | Yes |
| Stock per product | Yes | Yes |
| Discount coupon | Yes (when created) | Yes |
| Shipping/delivery options | Optional | Yes (when created) |
| Order and status in the backoffice | Yes | Yes |
| Customer order history | Yes (according to customer mode) | Yes (according to customer mode) |

### 2.1 Simple checkout

Ideal for consulting, services and one-item-at-a-time sales:

1. The site shows active products/services with price and a **Buy** button.
2. The button opens `/s/<slug>/checkout?product=<id>` (no cart).
3. The customer enters name, email, phone and, if the product requires shipping, picks a shipping option.
4. The customer chooses a payment method supported by the provider (Pix, card, boleto).
5. The order is created as `pending` and the provider creates the checkout.
6. The customer is taken to the provider's hosted checkout or receives Pix/boleto data; the site tracks the order at `/s/<slug>/pedido/<token>`.
7. The webhook confirms payment and the backoffice updates the order to `paid`.

### 2.2 Full store

An e-commerce flow without creating a theme or code:

- Catalog with image (URL `https`), category, description, price in cents and optional stock (empty = unlimited).
- Cart stored in the browser (`localStorage`), with add, quantity change and remove.
- Coupons per site:
  - `percent`: percentage discount (integer 1 to 100);
  - `fixed`: fixed amount in cents;
  - minimum subtotal, optional usage limit, optional expiry and active flag.
- Shipping/delivery options per site: name, amount in cents, note and active flag. With no options, shipping is zero.
- Stock reserved when the order is created and returned if the order is canceled, fails or expires unpaid.
- Order history in the backoffice and, for the customer, under “My orders” when the customer mode allows an account.

## 3. Customer mode (chosen in the backoffice)

Each site chooses independently:

| Mode | Behavior | Customer account |
|---|---|---|
| **Guest only** (`guest`) | Purchase without registration; the order keeps the entered name, email, phone and address; tracking through the order token link | Account interface hidden |
| **Optional account** (`optional`) | Guests buy normally; those who want can create an account and sign in to see history | Registration and login available |
| **Required account** (`required`) | The customer must sign in or register before finishing the order | Checkout requires a customer session |

Rules:

- The administrator can **change the mode at any time**; past orders remain valid.
- Customers are isolated per site: the same email on two sites creates two independent accounts.
- Customer registration: name, email, phone (optional) and password (at least 8 characters, PBKDF2-SHA256 with salt), **or** a Google account.
- **Google sign-in for customers:** when Google OAuth is configured in the Factory and the administrator enables that option for the site, the customer sees “Sign in with Google” and “Create account with Google” in the customer area and at checkout (optional/required mode). On the first Google sign-in, the verified email automatically creates that customer account on that site (`google_sub` linked); an existing account with the same email is linked to Google. A customer created with Google only can set a password later under **My account**. Google accounts are isolated per site and never grant access to `/admin`.
- Customer login: email and password and/or Google; `HttpOnly`, `SameSite=Lax` cookie with `Path=/s/<slug>` so it does not leak between sites; valid for 7 days.
- The administrator freely chooses per site whether Google sign-in for customers is enabled (`customer_google_enabled`), independently of administrator Google sign-in.
- Expired session or logout never deletes completed orders.
- A registered customer sees order name, date, items, total and status under “My orders” on that site.
- A guest tracks the order through `/s/<slug>/pedido/<token>` (a random, unguessable token).
- LGPD/privacy: store only what is needed for the order and account; hash passwords; no card data in the Factory.

## 4. Administrators and sign-in methods

- The first administrator is created at `/setup` (or by the local wizard) with email, name and password — or with Google, and can later set a password under **Account**.
- Under **Settings → Administrators**, the current administrator can:
  - add another administrator (email, name and initial password, or Google only);
  - remove another administrator (never themselves or the last administrator);
  - reset another administrator's password.
- All administrators in the MVP have the same power (`admin` role); different roles come later.
- **Any administrator can sign in both ways**, as long as each is available:
  - **Email and password**, when a password is set;
  - **Google account**, when Google OAuth is configured and the verified Google email matches the administrator's email. On first sign-in, Google's `sub` is linked automatically to that administrator.
- On the login page, the email/password form always appears and the **Sign in with Google** button appears when Google is configured.
- An administrator created with Google only can use Google immediately and set a password later under **Account → Change password**.
- Changing a password requires the current password when one exists; the current session stays valid.
- Safety limit: 8 password failures per email within 15 minutes temporarily lock new attempts; the message does not reveal whether the email exists.
- Google sign-in only creates a session for an email already registered as an administrator; it never creates an administrator by itself.

## 5. Payment providers and adapters

### 5.1 List and logos in the backoffice

The **Store and payments** screen lists the provider catalog with **logo**, name, status (`available`, `installed`, `not installed`) and supported methods:

- **Mercado Pago** — Pix, card, boleto;
- **Stripe** — card, Pix (Brazil), subscriptions;
- **PagSeguro / PagBank** — Pix, card, boleto;
- **Asaas** — Pix, boleto, card;
- **Pagar.me** — Pix, card, boleto;
- **InfinitePay** — Pix, card, simple checkout.

The catalog is extensible: in the first delivery, these **six providers** are implemented as reference adapters; further Brazilian providers join using the same format/contract as a base, with their own logo at `sandbox/public/assets/providers/<id>.svg`, declaring payment methods, credential fields and webhook URL — without changing the Factory core. Logos identify the services; trademarks belong to their respective owners.

### 5.2 Adapters downloaded on demand

The Factory core contains no provider-specific rules. Each provider is a separate **adapter** obtained on demand, in the same spirit as the Redoma bootstrap — but **all of that code belongs to your project, never to Redoma**: the engine knows nothing about stores, payment methods, providers, customers or administration; it only provides routing, SQLite, outbound HTTP, secrets, cron and tests. Payment methods (`pix`, `card`, `boleto`), credentials, checkout and webhooks live in `sandbox/payments/` and in the project's scripts/catalog.

```text
payment-providers.json        catalog: id, name, logo, adapter repo/URL, version
scripts/payments.mjs          list, download, update and remove adapters
sandbox/payments/providers/   downloaded adapters (generated/versioned as chosen)
site_payments (SQLite)        active provider, environment and encrypted credentials per site
```

- `node scripts/payments.mjs list` shows the catalog and what is installed.
- `node scripts/payments.mjs add <id>` downloads the chosen adapter from the configured source into `sandbox/payments/providers/<id>.ts` and records the installed provider in the catalog.
- `node scripts/payments.mjs remove <id>` removes an adapter not used by active sites (or asks for confirmation to disable it first).
- Because Cloudflare Workers need the code in the bundle, **downloading a new adapter requires a new build/deploy**. Inside the backoffice, an already installed provider can be chosen, enabled, configured, **changed** and have its credentials rotated without a new deploy.
- Downloaded adapters contain no secrets: credentials are encrypted in the database per site.
- If an adapter used by a site is removed, that site's payment is disabled with a warning until the adapter is reinstalled or the site switches provider.

![Payment adapters](../diagrams/payment-adapters-flow.svg)

### 5.3 Per-site configuration

Each site has its own `site_payments` record:

- `provider`: chosen provider id (`mercadopago`, `stripe`, `pagseguro`, `asaas`, `pagarme`, `infinitepay` or future);
- `enabled`: turns that site's checkout on/off;
- `mode`: `sandbox` (test) or `production`, chosen per site; the adapter uses the provider's corresponding endpoint;
- adapter-specific credentials, e.g. `accessToken`, `secretKey`, `webhookSecret`, `handle`, encrypted together with AES-GCM 256 bits (key derived from `FACTORY_MASTER_KEY`), **separated by environment** (`sandbox` and `production`) so switching environments never mixes keys;
- non-secret settings such as checkout display title, instructions and return URL.

Rules:

- **Account per site:** each site uses its owner's provider account/credentials; money goes straight to the provider account configured for that site.
- The backoffice never returns credentials or keys; it only shows “Key saved” and allows replacing or removing them.
- Without `FACTORY_MASTER_KEY`, the backoffice explains what to do and never stores credentials in plain text.
- Switching providers requires confirmation because credentials from the old provider are not reused.
- Changing one site's credentials or environment does not affect other sites.

### 5.4 Checkout and webhooks

The Factory never stores card data. By default it uses the provider's **hosted checkout**:

1. The customer clicks pay in the site checkout.
2. The Worker validates items, stock, coupon, shipping and customer; creates a `pending` order with a public token.
3. The adapter calls the provider API through `deps.http` with the site credentials and receives:
   - a hosted checkout URL to redirect the customer; or
   - Pix copy-and-paste/QR code data; or
   - a boleto link/digitable line.
4. The order stores the external id and public payment data (never credentials).
5. The provider calls the public webhook:
   `https://<address>/api/payments/webhook/<provider>/<siteId>`
6. The adapter verifies the webhook signature/token, finds the order by external id/reference and returns the new status.
7. The Worker writes the event to `payment_events` (idempotent by `provider + event_id`), updates the order to `paid`, `failed`, `canceled` or `refunded`, and confirms coupon use and payment.
8. The customer sees the new status at `/s/<slug>/pedido/<token>`.

Order statuses: `pending`, `paid`, `failed`, `canceled`, `refunded`.

Payment methods at checkout depend on what the adapter and provider account support: `pix`, `card`, `boleto`. The adapter rejects an unsupported method with a clear message before calling the provider.

## 6. Backoffice: store and payment screens

### 6.1 In the site editor — “Store and payments” tab

- **Sell on this site:** off / simple checkout / full store.
- **Customer mode:** guest only / optional account / required account.
- **Active provider:** cards with logo, installed status, environment (test or production), status and **Change** button.
- **Provider credentials:** fields defined by the adapter (password), **Save credentials** button, encryption notice and **Remove** button.
- **Products/services:** list with name, price, stock, active; New, Edit, Delete buttons; form with image URL, category, description, optional stock and active flag.
- **Coupons:** list and create/edit/remove (code, percent/fixed type, value, minimum subtotal, limit, expiry, active).
- **Shipping and delivery:** per-site options (name, price, note, active).
- **Webhook:** copyable URL per provider/site to register in the provider dashboard.

### 6.2 Orders, customers and payments

- **Orders:** filters by site and status; table with number/date, customer, items, total, method, provider, status, Details button. Details show items, address, external reference and webhook event history.
- **Customers:** per site, with name, email, phone, order count and total spent (paid orders). Visible according to the customer mode and existing data.
- **Analytics:** paid sales per period and site (amount and count), alongside existing visits.
- **Settings → Administrators:** administrator list, available method (password/Google), add, remove (respecting the last administrator) and reset password.

## 7. Security, privacy and limits

- **Payment credentials:** AES-GCM 256 bits per site, key derived via SHA-256 from `FACTORY_MASTER_KEY`; random 12-byte IV per value; never returned by the API nor rendered into HTML.
- **Site isolation:** orders, products, coupons, customers, customer sessions and settings carry `site_id`; public APIs resolve the site by slug and never accept another `site_id`.
- **Webhooks:** signature/token verification by the adapter; repeated events do not duplicate effects; payload stored for audit without exposing secrets.
- **CSRF/XSS:** every administrative mutation requires `X-Factory-CSRF: 1` and a matching `Origin` when present; rendering escapes text; site content cannot execute arbitrary HTML/JS.
- **Passwords:** administrators and customers use PBKDF2-SHA256 with salt; never plain text.
- **Card data:** the Factory never collects or stores card numbers; checkout is hosted by the provider.
- **LGPD/privacy:** collect name, email, phone and address only when needed; never store visitor IP in analytics; allow customer account and personal data deletion upon the data subject's request.
- **Provider practices:** fees, payout schedules, anti-fraud and tax obligations belong to each site's provider account.

## 8. Acceptance criteria (payments and store)

- [ ] The administrator chooses in the backoffice: no selling, simple checkout or full store, and the customer mode (`guest`/`optional`/`required`).
- [ ] The administrator adds/removes other administrators; the last administrator cannot be removed.
- [ ] An administrator with both password and linked Google can sign in either way; a Google-only administrator can set a password and then use both.
- [ ] The backoffice lists providers with logo and status; an installed adapter can be chosen, changed and configured per site without a new deploy.
- [ ] Payment credentials are encrypted per site, never appear in the API and require `FACTORY_MASTER_KEY`; replace/remove work.
- [ ] Products, coupons and shipping have CRUD in the backoffice; simple checkout sells one item directly; full store sells a multi-item cart.
- [ ] Stock is reserved on order creation and returned on cancellation/failure; coupons respect minimum, expiry and limit.
- [ ] Checkout creates a `pending` order, calls the adapter and redirects/returns payment data; a valid webhook confirms it and is idempotent.
- [ ] A webhook without a valid signature/token is rejected with 401/403 and does not change the order.
- [ ] In `optional` mode a customer can buy as a guest or create an account; in `required` mode only signed-in customers buy; accounts are isolated per site.
- [ ] A registered customer sees their orders and status; a guest tracks the order through the token link.
- [ ] Guest orders remain viewable and are not deleted when the customer mode changes.
- [ ] Redoma automated tests cover authentication, store, checkout, coupons, stock, webhook and cross-site isolation.
