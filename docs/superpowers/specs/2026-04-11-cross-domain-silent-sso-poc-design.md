---
name: Cross-Domain Silent SSO POC Design
description: POC architecture for demonstrating silent SSO across three domains using SameSite=None cookies, with local Docker Compose setup and Auth0 integration in Phase 2
type: specification
date: 2026-04-11
---

# Cross-Domain Silent SSO POC Design

## Overview

This POC demonstrates **silent Single Sign-On (SSO) across three different domains** using OIDC-compliant identity providers. The key validation: when an IDP sets a `SameSite=None` session cookie, an iframe on a different domain can silently authenticate by leveraging that cookie.

**Goal:** Prove that the browser mechanism works (SameSite=None enables cross-domain cookie access) and demonstrate a realistic workflow where users authenticate once and gain SSO across related applications.

## Architecture

### High-Level Flow

```
User Browser
    ↓
Caddy (HTTPS reverse proxy, self-signed certs)
    ├─ app.local → Domain A (Hosting app)
    ├─ iframe-app.local → Domain B (Iframe relying party)
    └─ idp.local → Domain C (OIDC Provider)
```

### User Flow

1. User navigates to `https://app.local` (hosting page, Domain A)
2. User clicks "Log In" → redirected to `idp.local` (Domain C) for authentication
3. User authenticates at Domain C; IDP sets `SameSite=None` session cookie and redirects to Domain A
4. User is now authenticated on Domain A with active session
5. User navigates to `/iframe-page` on Domain A
6. Page contains iframe pointing to `https://iframe-app.local/iframe-check-auth` (Domain B)
7. Iframe loads and initiates silent SSO:
   - Calls `idp.local/userinfo` with `credentials: 'include'` (browser sends SameSite=None cookie)
   - IDP recognizes valid session cookie → returns user info
   - Iframe posts user info back to parent page via `postMessage`
8. Parent page displays authenticated user information

## System Design

### Three Independent Microservices

#### Domain A: Hosting App (app.local)
- **Purpose:** Relying party that authenticates users interactively with the IDP
- **Technology:** Node.js/Express with `oidc-provider` client (e.g., `openid-client`)
- **Key Endpoints:**
  - `GET /` — Landing page with link to iframe page
  - `GET /login` — Initiates OIDC flow, redirects to `idp.local/authorize`
  - `GET /callback` — OIDC callback, exchanges auth code for tokens, establishes session
  - `GET /dashboard` — User dashboard (requires authenticated session)
  - `GET /iframe-page` — Page containing iframe from Domain B
- **Session Management:** Express session middleware, stores user info in server-side session
- **Configuration:**
  - OIDC client ID/secret configured for `app.local`
  - Redirect URI: `https://app.local/callback`
  - Post-logout redirect: `https://app.local`

#### Domain B: Iframe Relying Party (iframe-app.local)
- **Purpose:** Separate application that demonstrates silent SSO via iframe
- **Technology:** Node.js/Express with `oidc-provider` client
- **Key Endpoints:**
  - `GET /iframe-check-auth` — Iframe endpoint that initiates silent SSO
    - Makes fetch request to `idp.local/userinfo` with `credentials: 'include'`
    - Returns JSON with user info or error
    - Page contains minimal HTML + JavaScript to post message to parent
  - `GET /user` — Standard authenticated endpoint (for context)
- **Silent SSO Logic:**
  ```javascript
  // In /iframe-check-auth endpoint or client-side script
  fetch('https://idp.local/userinfo', {
    credentials: 'include',  // Send cookies with cross-origin request
    headers: {
      'Accept': 'application/json'
    }
  })
  .then(res => res.json())
  .then(userInfo => {
    // Post message to parent window
    window.parent.postMessage({ type: 'auth_success', user: userInfo }, 'https://app.local');
  })
  .catch(err => {
    window.parent.postMessage({ type: 'auth_error', error: err.message }, 'https://app.local');
  });
  ```
- **Configuration:**
  - OIDC client ID/secret configured for `iframe-app.local`
  - Redirect URI: `https://iframe-app.local/callback` (for reference, not used in silent SSO flow)

#### Domain C: OIDC Provider (idp.local)
- **Purpose:** Identity provider that issues SameSite=None session cookies
- **Technology:** `oidc-provider` (npm package) — OIDC-compliant mock IDP
- **Key Configuration:**
  - **Session Cookie:** `SameSite=None; Secure; HttpOnly; Path=/`
    - `SameSite=None` — allows cross-origin requests to send the cookie
    - `Secure` — only sent over HTTPS (required when SameSite=None)
    - `HttpOnly` — protects against JavaScript access
  - **HTTPS Requirement:** Caddy enforces HTTPS for all domains
- **Key Endpoints:**
  - `GET /authorize` — Standard OIDC authorize endpoint
  - `POST /token` — Token endpoint
  - `GET /userinfo` — Returns user info (requires valid session cookie)
  - `POST /logout` — Clears session cookie
  - `GET /.well-known/openid-configuration` — OIDC discovery
- **Mock Accounts:** Hardcoded user accounts (e.g., user@example.com / password) for simplicity
- **Minimal UI:** "Damn it down" — single login form, no extra features

## File Structure

```
elemnta_poc/
├── docker-compose.yml              # Orchestrates all 3 services + Caddy
├── README.md                       # Setup & run instructions
├── .env.example                    # Template for environment variables
├── .gitignore
│
├── caddy/
│   ├── Caddyfile                   # Reverse proxy routing config
│   ├── Dockerfile                  # Caddy image (if custom config needed)
│   └── certs/                      # Generated self-signed certs (gitignored)
│
├── apps/
│   ├── domain-a/                   # Hosting app (interactive OIDC login)
│   │   ├── src/
│   │   │   ├── index.js            # Express server, routes
│   │   │   ├── oidc.js             # OIDC client initialization
│   │   │   ├── session.js          # Session middleware config
│   │   │   └── views/
│   │   │       ├── layout.html
│   │   │       ├── landing.html
│   │   │       ├── login.html
│   │   │       ├── dashboard.html
│   │   │       └── iframe-page.html
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── .env.example
│   │
│   ├── domain-b/                   # Iframe relying party (silent SSO)
│   │   ├── src/
│   │   │   ├── index.js            # Express server
│   │   │   ├── oidc.js             # OIDC client config
│   │   │   ├── routes/
│   │   │   │   └── iframe-check-auth.js
│   │   │   └── views/
│   │   │       └── iframe-silent-sso.html
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── .env.example
│   │
│   └── domain-c/                   # OIDC Provider (oidc-provider)
│       ├── src/
│       │   ├── index.js            # oidc-provider setup
│       │   ├── config.js           # Configuration (SameSite=None, etc.)
│       │   ├── accounts.js         # Mock user accounts
│       │   └── views/
│       │       └── login.html      # Minimal login form
│       ├── Dockerfile
│       ├── package.json
│       └── .env.example
│
├── tests/
│   ├── playwright.config.ts        # Playwright configuration
│   └── e2e/
│       ├── silent-sso.spec.ts      # E2E test: full flow validation
│       └── utils/
│           └── test-helpers.ts     # Shared utilities
│
├── terraform/                      # Phase 2: Auth0 provisioning
│   ├── main.tf                     # Terraform main config
│   ├── variables.tf                # Input variables
│   ├── outputs.tf                  # Output values
│   └── .tfvars.example             # Example vars (Auth0 org, domain)
│
└── docs/
    ├── superpowers/
    │   └── specs/
    │       └── 2026-04-11-cross-domain-silent-sso-poc-design.md
    ├── LOCAL_SETUP.md              # How to run locally
    ├── PHASE_2_AUTH0.md            # Auth0 integration guide
    └── ARCHITECTURE.md             # Detailed architecture notes
```

## Docker Compose Setup

### Services

```yaml
version: '3.9'

services:
  caddy:
    image: caddy:latest
    ports:
      - "443:443"
      - "80:80"
    volumes:
      - ./caddy/Caddyfile:/etc/caddy/Caddyfile
      - caddy_data:/data
      - caddy_config:/config
    networks:
      - sso-network

  domain-a:
    build: ./apps/domain-a
    environment:
      - NODE_ENV=development
      - PORT=3001
      - OIDC_ISSUER=https://idp.local
      - OIDC_CLIENT_ID=domain-a-client
      - OIDC_CLIENT_SECRET=domain-a-secret
      - OIDC_REDIRECT_URI=https://app.local/callback
    ports:
      - "3001:3001"
    networks:
      - sso-network

  domain-b:
    build: ./apps/domain-b
    environment:
      - NODE_ENV=development
      - PORT=3002
      - OIDC_ISSUER=https://idp.local
      - OIDC_CLIENT_ID=domain-b-client
      - OIDC_CLIENT_SECRET=domain-b-secret
      - OIDC_REDIRECT_URI=https://iframe-app.local/callback
    ports:
      - "3002:3002"
    networks:
      - sso-network

  domain-c:
    build: ./apps/domain-c
    environment:
      - NODE_ENV=development
      - PORT=3003
      - ISSUER=https://idp.local
    ports:
      - "3003:3003"
    networks:
      - sso-network

networks:
  sso-network:
    driver: bridge

volumes:
  caddy_data:
  caddy_config:
```

### Caddyfile Configuration

```
{
  auto_https disable_redirects
}

app.local:443 {
  tls internal
  reverse_proxy domain-a:3001
}

iframe-app.local:443 {
  tls internal
  reverse_proxy domain-b:3002
}

idp.local:443 {
  tls internal
  reverse_proxy domain-c:3003
}
```

## Local Development Setup

### /etc/hosts Configuration

Add to `/etc/hosts` (on macOS/Linux, typically `/etc/hosts`; on Windows, `C:\Windows\System32\drivers\etc\hosts`):

```
127.0.0.1 app.local
127.0.0.1 iframe-app.local
127.0.0.1 idp.local
```

### Running Locally

```bash
# 1. Clone/setup repo
git clone <repo>
cd elemnta_poc

# 2. Create .env files from examples
cp apps/domain-a/.env.example apps/domain-a/.env
cp apps/domain-b/.env.example apps/domain-b/.env
cp apps/domain-c/.env.example apps/domain-c/.env

# 3. Start Docker Compose
docker-compose up

# 4. Open browser, navigate to https://app.local
# Accept self-signed certificate warning
# Follow the flow: Log in → iframe page → silent SSO demo
```

### Manual Testing Flow

1. Open `https://app.local` (accept cert warning)
2. Click "Log In" → redirected to `https://idp.local`
3. Enter credentials (e.g., `user@example.com` / `password`)
4. Redirected back to `https://app.local/dashboard` (authenticated)
5. Open browser DevTools → Network tab → check for `session` cookie with `SameSite=None`
6. Navigate to `https://app.local/iframe-page`
7. Observe iframe load `https://iframe-app.local/iframe-check-auth`
8. Check DevTools → the fetch to `/userinfo` succeeds with 200 (cookie is sent automatically)
9. Page displays user info from iframe response

## Testing Strategy (Playwright)

### E2E Test: Silent SSO Flow

**File:** `tests/e2e/silent-sso.spec.ts`

**Scenario:**
1. Navigate to `https://app.local`
2. Click login → authenticate at IDP
3. Verify redirect back to Domain A dashboard
4. Verify session cookie with `SameSite=None; Secure`
5. Navigate to iframe page
6. Verify iframe loads and initiates silent SSO
7. Verify iframe receives user info without explicit login
8. Verify user info matches authenticated user from step 2

**Key Assertions:**
- IDP session cookie is present and has correct attributes
- Iframe fetch to `/userinfo` returns 200 (not 401)
- Iframe user info matches Domain A authenticated user
- No additional login prompt appears in iframe

**Playwright Features Used:**
- Multi-context testing (parent + iframe)
- Network interception (verify `/userinfo` request)
- Cookie inspection
- PostMessage event listening

## Phase 2: Auth0 Integration

### Overview

Phase 2 swaps the local `oidc-provider` IDP with Auth0 as the production IDP, while keeping Domain A and B local.

### Terraform Provisioning

**File:** `terraform/main.tf`

**Resources:**
- Auth0 application for Domain A (app.local → production domain)
- Auth0 application for Domain B (iframe-app.local → production domain)
- Auth0 rules/actions for cookie configuration (if needed)
- Output: application IDs, client secrets

**Usage:**
```bash
cd terraform
terraform init
terraform plan -var-file=prod.tfvars
terraform apply -var-file=prod.tfvars
```

### Configuration Changes

**Domain A & B:**
- Update OIDC client config to point to Auth0 endpoints (issuer, client ID, secrets from Terraform)
- Redirect URIs updated to production domains (e.g., `https://app.example.com/callback`)

**Domain C:**
- Disabled in docker-compose.yml or removed entirely
- Auth0 becomes the source of truth for SameSite=None cookie behavior

### Domain Structure for Phase 2

**Assumption:** In Phase 2, Domain A and B have real production domains (e.g., `app.example.com`, `iframe-app.example.com`). Auth0 is configured as the IDP for these domains. The same Docker Compose setup can be adapted by:
- Updating environment variables to point to Auth0's endpoints
- Updating redirect URIs in Auth0 application configs
- Using Terraform outputs to populate env vars

Alternatively, for hybrid testing (local + Auth0), Domain C could remain local but forward requests to Auth0 (though this requires additional proxy logic and is out of scope for Phase 2).

## Error Handling & Edge Cases

### Session Cookie Not Sent (SameSite Issue)

**Symptom:** Iframe fetch to `/userinfo` returns 401; cookie is not sent.

**Causes & Fixes:**
- IDP cookie missing `SameSite=None` flag → verify `oidc-provider` config sets this
- HTTPS not enforced → Caddy must use `tls internal` to create valid HTTPS
- Cookie `Domain` attribute mismatch → ensure IDP cookie does not restrict domain
- Browser security policy → some browsers require explicit CORS preflight; ensure `Access-Control-Allow-Credentials: true`

### CORS Issues

**Symptom:** Iframe fetch fails with CORS error.

**Fixes:**
- IDP must include `Access-Control-Allow-Origin: https://iframe-app.local` (or `*` in dev)
- IDP must include `Access-Control-Allow-Credentials: true`
- Preflight OPTIONS request must be handled

### PostMessage Cross-Origin

**Symptom:** Iframe cannot post message to parent.

**Fix:**
- Parent must listen for message with correct `origin` check: `event.origin === 'https://app.local'`
- Iframe must post with explicit target origin: `window.parent.postMessage({ ... }, 'https://app.local')`

## Success Criteria

✅ **Phase 1 Complete When:**
- All three domains run locally via Docker Compose with HTTPS (self-signed certs)
- User can log in interactively on Domain A
- IDP session cookie has `SameSite=None; Secure; HttpOnly`
- Iframe on Domain B silently retrieves user info using IDP cookie
- Playwright E2E tests pass
- README documents setup, /etc/hosts configuration, and manual testing flow

✅ **Phase 2 Complete When:**
- Terraform provisions Auth0 applications
- Domain A & B configs can switch between local IDP and Auth0
- Silent SSO works with Auth0 as IDP
- Full workflow documented

## Out of Scope

- Production deployment (Phase 2 focuses on local setup + Auth0 prep)
- Advanced Auth0 rules/actions (use defaults)
- Custom branding or UI styling (minimal, functional design)
- Multi-tenant support or advanced IAM features
- Performance optimization or scalability
