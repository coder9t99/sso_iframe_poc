# Cross-Domain Silent SSO POC

Demonstrates **silent Single Sign-On (SSO) across three different domains** using OIDC-compliant identity providers with SameSite=None cookies.

## What This POC Proves

✅ Browser mechanism: SameSite=None enables cross-domain cookie access
✅ Realistic workflow: User authenticates on Domain A → silently inherits session on Domain B's iframe
✅ OIDC compliance: Standard OIDC protocol with oidc-provider (Phase 1) and Auth0 (Phase 2)

## Quick Start

### Prerequisites
- Docker & Docker Compose
- Node.js 18+ (optional, for local dev)

### Setup

1. **Update /etc/hosts:**
```bash
127.0.0.1 app.local
127.0.0.1 iframe-app.local
127.0.0.1 idp.local
```

2. **Create .env files:**
```bash
cp apps/domain-a/.env.example apps/domain-a/.env
cp apps/domain-b/.env.example apps/domain-b/.env
cp apps/domain-c/.env.example apps/domain-c/.env
```

3. **Start Docker Compose:**
```bash
docker-compose up --build
```

4. **Open browser:**
```
https://app.local
```
(Accept self-signed certificate warning)

## Manual Testing Flow

1. **Landing Page**: https://app.local
2. **Login**: Click "Go to Login" → "Initiate OIDC Login"
3. **IDP Authentication**: Enter user@example.com / password
4. **Dashboard**: View authenticated user info
5. **Iframe Page**: Click "View Iframe Page" to see silent SSO demo
6. **Verify**: Iframe loads without login prompt, displays user info

## Automated Testing

```bash
npm install
npm run test:e2e        # Run tests
npm run test:e2e:ui     # Interactive mode
npm run test:e2e:debug  # Debug mode
```

## Architecture

- **Domain A** (app.local): Hosting app with interactive OIDC login
- **Domain B** (iframe-app.local): Iframe app with silent SSO capability
- **Domain C** (idp.local): OIDC provider (SameSite=None session cookie)
- **Caddy**: Reverse proxy for HTTPS (self-signed certs)

## Project Structure

```
elemnta_poc/
├── docker-compose.yml              # Orchestration
├── caddy/Caddyfile                 # HTTPS routing
├── apps/
│   ├── domain-a/                   # Hosting app
│   ├── domain-b/                   # Iframe app
│   └── domain-c/                   # OIDC Provider
├── tests/
│   └── e2e/silent-sso.spec.ts      # Playwright tests
├── docs/
│   ├── LOCAL_SETUP.md              # Detailed local setup
│   └── ARCHITECTURE.md             # Architecture notes
└── README.md                       # This file
```

## Troubleshooting

### /etc/hosts not working
Clear DNS cache:
- macOS: `sudo dscacheutil -flushcache`
- Linux: `sudo systemctl restart systemd-resolved`
- Windows: `ipconfig /flushdns`

### Certificate warnings
Click "Advanced" → "Proceed to app.local (unsafe)" in browser

### Silent SSO failing (iframe returns 401)
1. Check DevTools → Cookies → look for session cookie with SameSite=None
2. Check DevTools → Network → verify /userinfo request to idp.local
3. Restart Docker Compose: `docker-compose down && docker-compose up`

## Next Steps

- **Phase 2**: Integrate Auth0 using Terraform
- **Production**: Deploy with proper SSL certificates
- **Advanced**: Add logout synchronization across domains

For detailed setup guide, see [LOCAL_SETUP.md](./docs/LOCAL_SETUP.md)
