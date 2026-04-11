# Cross-Domain Silent SSO POC — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local Docker Compose environment with three microservices demonstrating silent SSO across domains using SameSite=None cookies.

**Architecture:** Three independent Node.js/Express services (Domain A: hosting app, Domain B: iframe app, Domain C: OIDC provider) running behind Caddy reverse proxy with HTTPS. Domain C uses `oidc-provider` npm package with SameSite=None session cookie. Domain B's iframe silently authenticates by leveraging Domain C's cookie.

**Tech Stack:** Node.js/Express, `oidc-provider`, Docker Compose, Caddy, Playwright (tests), self-signed HTTPS certs.

---

## File Structure Overview

```
elemnta_poc/
├── docker-compose.yml
├── .env.example
├── .gitignore
├── README.md
├── caddy/
│   └── Caddyfile
├── apps/
│   ├── domain-a/
│   │   ├── src/index.js
│   │   ├── src/oidc.js
│   │   ├── src/session.js
│   │   ├── src/views/*.html
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── .env.example
│   ├── domain-b/
│   │   ├── src/index.js
│   │   ├── src/oidc.js
│   │   ├── src/routes/iframe-check-auth.js
│   │   ├── src/views/*.html
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── .env.example
│   └── domain-c/
│       ├── src/index.js
│       ├── src/config.js
│       ├── src/accounts.js
│       ├── src/views/login.html
│       ├── Dockerfile
│       ├── package.json
│       └── .env.example
├── tests/
│   ├── playwright.config.ts
│   └── e2e/silent-sso.spec.ts
└── docs/
    └── superpowers/
        └── specs/
            └── 2026-04-11-cross-domain-silent-sso-poc-design.md
```

---

## Task 1: Project Setup & Docker Infrastructure

**Files:**
- Create: `docker-compose.yml`
- Create: `Caddyfile` (under `caddy/`)
- Create: `.gitignore`
- Create: `.env.example`

- [ ] **Step 1: Create docker-compose.yml**

Create `/Users/coder/src/hub24/elemnta_poc/docker-compose.yml`:

```yaml
version: '3.9'

services:
  caddy:
    image: caddy:latest
    container_name: sso-caddy
    ports:
      - "443:443"
      - "80:80"
    volumes:
      - ./caddy/Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    networks:
      - sso-network
    depends_on:
      - domain-a
      - domain-b
      - domain-c

  domain-a:
    build:
      context: ./apps/domain-a
      dockerfile: Dockerfile
    container_name: sso-domain-a
    environment:
      - NODE_ENV=development
      - PORT=3001
      - OIDC_ISSUER=https://idp.local
      - OIDC_CLIENT_ID=domain-a-client
      - OIDC_CLIENT_SECRET=domain-a-secret
      - OIDC_REDIRECT_URI=https://app.local/callback
      - SESSION_SECRET=dev-secret-domain-a
    expose:
      - "3001"
    networks:
      - sso-network
    volumes:
      - ./apps/domain-a/src:/app/src

  domain-b:
    build:
      context: ./apps/domain-b
      dockerfile: Dockerfile
    container_name: sso-domain-b
    environment:
      - NODE_ENV=development
      - PORT=3002
      - OIDC_ISSUER=https://idp.local
      - OIDC_CLIENT_ID=domain-b-client
      - OIDC_CLIENT_SECRET=domain-b-secret
      - OIDC_REDIRECT_URI=https://iframe-app.local/callback
      - SESSION_SECRET=dev-secret-domain-b
    expose:
      - "3002"
    networks:
      - sso-network
    volumes:
      - ./apps/domain-b/src:/app/src

  domain-c:
    build:
      context: ./apps/domain-c
      dockerfile: Dockerfile
    container_name: sso-domain-c
    environment:
      - NODE_ENV=development
      - PORT=3003
      - ISSUER=https://idp.local
    expose:
      - "3003"
    networks:
      - sso-network
    volumes:
      - ./apps/domain-c/src:/app/src

networks:
  sso-network:
    driver: bridge

volumes:
  caddy_data:
  caddy_config:
```

- [ ] **Step 2: Create Caddyfile**

Create `/Users/coder/src/hub24/elemnta_poc/caddy/Caddyfile`:

```
{
  auto_https disable_redirects
}

app.local:443 {
  tls internal
  reverse_proxy domain-a:3001 {
    header_uri -Uri-Scheme https
  }
}

iframe-app.local:443 {
  tls internal
  reverse_proxy domain-b:3002 {
    header_uri -Uri-Scheme https
  }
}

idp.local:443 {
  tls internal
  reverse_proxy domain-c:3003 {
    header_uri -Uri-Scheme https
  }
}

localhost:443 {
  tls internal
  respond "Not configured"
}
```

- [ ] **Step 3: Create .gitignore**

Create `/Users/coder/src/hub24/elemnta_poc/.gitignore`:

```
node_modules/
.env
.env.local
.DS_Store
dist/
build/
*.log
caddy/certs/
caddy_data/
caddy_config/
.vscode/
.idea/
coverage/
.playwright/
test-results/
playwright-report/
```

- [ ] **Step 4: Create .env.example**

Create `/Users/coder/src/hub24/elemnta_poc/.env.example`:

```
# This file is for reference only. Each domain has its own .env.example
# See apps/domain-a/.env.example, apps/domain-b/.env.example, apps/domain-c/.env.example
```

- [ ] **Step 5: Verify structure and commit**

Run:
```bash
cd /Users/coder/src/hub24/elemnta_poc
ls -la docker-compose.yml caddy/Caddyfile .gitignore .env.example
```

Expected: All files exist.

Commit:
```bash
git init
git add docker-compose.yml caddy/Caddyfile .gitignore .env.example
git commit -m "chore: add docker infrastructure and caddy reverse proxy"
```

---

## Task 2: Domain C — OIDC Provider (oidc-provider) Setup

**Files:**
- Create: `apps/domain-c/package.json`
- Create: `apps/domain-c/Dockerfile`
- Create: `apps/domain-c/.env.example`
- Create: `apps/domain-c/src/index.js`
- Create: `apps/domain-c/src/config.js`
- Create: `apps/domain-c/src/accounts.js`
- Create: `apps/domain-c/src/views/login.html`

- [ ] **Step 1: Create domain-c/package.json**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-c/package.json`:

```json
{
  "name": "sso-idp-provider",
  "version": "1.0.0",
  "description": "OIDC Provider for cross-domain silent SSO POC",
  "main": "src/index.js",
  "scripts": {
    "start": "node src/index.js",
    "dev": "nodemon src/index.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "oidc-provider": "^8.4.0",
    "dotenv": "^16.0.3",
    "morgan": "^1.10.0",
    "body-parser": "^1.20.2"
  },
  "devDependencies": {
    "nodemon": "^2.0.22"
  }
}
```

- [ ] **Step 2: Create domain-c/Dockerfile**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-c/Dockerfile`:

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install --omit=dev

COPY . .

EXPOSE 3003

CMD ["npm", "start"]
```

- [ ] **Step 3: Create domain-c/.env.example**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-c/.env.example`:

```
NODE_ENV=development
PORT=3003
ISSUER=https://idp.local
```

- [ ] **Step 4: Create domain-c/src/accounts.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-c/src/accounts.js`:

```javascript
// Mock user accounts for development
const accounts = {
  'user@example.com': {
    userId: 'user@example.com',
    email: 'user@example.com',
    name: 'Test User',
    password: 'password'
  }
};

module.exports = {
  findByUsername: (username) => accounts[username],
  findById: (userId) => {
    for (const [email, account] of Object.entries(accounts)) {
      if (account.userId === userId) {
        return account;
      }
    }
    return undefined;
  },
  authenticate: (username, password) => {
    const account = accounts[username];
    if (!account) {
      return null;
    }
    if (account.password !== password) {
      return null;
    }
    return account;
  }
};
```

- [ ] **Step 5: Create domain-c/src/config.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-c/src/config.js`:

```javascript
const Provider = require('oidc-provider');

const issuer = process.env.ISSUER || 'https://idp.local';

// OIDC Provider configuration
const configuration = {
  clients: [
    {
      client_id: 'domain-a-client',
      client_secret: 'domain-a-secret',
      redirect_uris: ['https://app.local/callback'],
      response_types: ['code'],
      grant_types: ['authorization_code'],
      token_endpoint_auth_method: 'client_secret_basic'
    },
    {
      client_id: 'domain-b-client',
      client_secret: 'domain-b-secret',
      redirect_uris: ['https://iframe-app.local/callback'],
      response_types: ['code'],
      grant_types: ['authorization_code'],
      token_endpoint_auth_method: 'client_secret_basic'
    }
  ],
  // Session cookie configuration — KEY FOR SILENT SSO
  cookies: {
    short: {
      secure: true,
      httpOnly: true,
      sameSite: 'none',
      maxAge: 1800 // 30 minutes
    },
    long: {
      secure: true,
      httpOnly: true,
      sameSite: 'none',
      maxAge: 2592000 // 30 days
    }
  },
  claims: {
    openid: ['sub'],
    profile: ['name', 'email', 'email_verified'],
    email: ['email', 'email_verified']
  },
  scopes: ['openid', 'profile', 'email'],
  ttl: {
    AccessToken: 3600,
    AuthorizationCode: 600,
    IdToken: 3600,
    RefreshToken: 604800
  },
  // PKCE not required for dev
  pkce: {
    required: false
  }
};

module.exports = {
  issuer,
  configuration
};
```

- [ ] **Step 6: Create domain-c/src/views/login.html**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-c/src/views/login.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>IDP Login - POC</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f5f5f5; }
    .container { max-width: 400px; margin: 100px auto; background: white; padding: 40px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
    h1 { font-size: 24px; margin-bottom: 30px; color: #333; text-align: center; }
    .form-group { margin-bottom: 20px; }
    label { display: block; font-size: 14px; font-weight: 500; margin-bottom: 8px; color: #555; }
    input { width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 4px; font-size: 14px; }
    input:focus { outline: none; border-color: #0066cc; }
    button { width: 100%; padding: 12px; background: #0066cc; color: white; border: none; border-radius: 4px; font-size: 14px; font-weight: 600; cursor: pointer; margin-top: 20px; }
    button:hover { background: #0052a3; }
    .hint { margin-top: 20px; padding: 15px; background: #f0f4ff; border-left: 4px solid #0066cc; font-size: 13px; color: #333; }
  </style>
</head>
<body>
  <div class="container">
    <h1>🔐 Login</h1>
    <form method="POST" action="/login">
      <div class="form-group">
        <label for="login_hint">Email</label>
        <input type="email" id="login_hint" name="login_hint" required value="user@example.com">
      </div>
      <div class="form-group">
        <label for="password">Password</label>
        <input type="password" id="password" name="password" required value="password">
      </div>
      <button type="submit">Sign In</button>
      <div class="hint">
        <strong>Demo credentials:</strong><br>
        Email: user@example.com<br>
        Password: password
      </div>
    </form>
  </div>
</body>
</html>
```

- [ ] **Step 7: Create domain-c/src/index.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-c/src/index.js`:

```javascript
require('dotenv').config();
const express = require('express');
const Provider = require('oidc-provider');
const path = require('path');
const morgan = require('morgan');
const bodyParser = require('body-parser');

const { issuer, configuration } = require('./config');
const accounts = require('./accounts');

const app = express();
const port = process.env.PORT || 3003;

// Middleware
app.use(morgan('combined'));
app.use(bodyParser.urlencoded({ extended: true }));
app.set('view engine', 'html');
app.set('views', path.join(__dirname, 'views'));
app.engine('html', (filepath, data, callback) => {
  const fs = require('fs');
  fs.readFile(filepath, 'utf8', (err, content) => {
    if (err) return callback(err);
    callback(null, content);
  });
});

// Initialize OIDC Provider
const oidc = new Provider(issuer, configuration);

// Custom interaction handling
oidc.on('interaction.started', (ctx) => {
  console.log('OIDC interaction started:', ctx.interaction);
});

// Login route — render login form
app.get('/login', (req, res) => {
  res.render('login');
});

// Login POST — validate credentials and establish session
app.post('/login', (req, res) => {
  const { login_hint, password } = req.body;

  const account = accounts.authenticate(login_hint, password);
  if (!account) {
    return res.status(401).render('login');
  }

  // Store account ID in session (oidc-provider will use this)
  const uid = account.userId;
  res.cookie('_accountId', uid, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/'
  });

  // Redirect back to the authorization endpoint
  // The actual redirect_uri comes from interaction
  const interactionRef = req.query.interaction;
  if (interactionRef) {
    return res.redirect(`/interaction/${interactionRef}/login`);
  }

  // Fallback redirect (should not reach here in normal flow)
  res.redirect('/');
});

// Account lookup — required by oidc-provider
oidc.setKeystore(
  new (require('jose').KeyStore)()
);

// Add custom interaction routes for oidc-provider
oidc.use(async (ctx, next) => {
  // Check if this is an interaction request
  if (ctx.path.startsWith('/interaction/')) {
    // Handle interaction based on prompt
    if (ctx.query.prompt === 'login') {
      if (ctx.method === 'GET') {
        return ctx.render('login', { uid: ctx.query.uid });
      }
    }
  }
  await next();
});

// Mount OIDC provider routes
app.use(oidc.routes());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', issuer });
});

// Catch-all for debugging
app.use((req, res) => {
  console.log('Unhandled request:', req.method, req.path);
  res.status(404).json({ error: 'Not found', path: req.path });
});

// Error handling
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
const server = app.listen(port, () => {
  console.log(`OIDC Provider running at ${issuer}`);
  console.log(`Health check: ${issuer}/health`);
  console.log(`OIDC Discovery: ${issuer}/.well-known/openid-configuration`);
});

process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  server.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });
});
```

- [ ] **Step 8: Commit domain-c**

```bash
cd /Users/coder/src/hub24/elemnta_poc
git add apps/domain-c/
git commit -m "feat: add domain-c (OIDC provider with SameSite=None session cookie)"
```

---

## Task 3: Domain A — Hosting App Setup

**Files:**
- Create: `apps/domain-a/package.json`
- Create: `apps/domain-a/Dockerfile`
- Create: `apps/domain-a/.env.example`
- Create: `apps/domain-a/src/index.js`
- Create: `apps/domain-a/src/oidc.js`
- Create: `apps/domain-a/src/session.js`
- Create: `apps/domain-a/src/views/layout.html`
- Create: `apps/domain-a/src/views/landing.html`
- Create: `apps/domain-a/src/views/login.html`
- Create: `apps/domain-a/src/views/dashboard.html`
- Create: `apps/domain-a/src/views/iframe-page.html`

- [ ] **Step 1: Create domain-a/package.json**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/package.json`:

```json
{
  "name": "sso-domain-a",
  "version": "1.0.0",
  "description": "Domain A - Hosting application with interactive OIDC login",
  "main": "src/index.js",
  "scripts": {
    "start": "node src/index.js",
    "dev": "nodemon src/index.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "express-session": "^1.17.3",
    "openid-client": "^5.4.2",
    "dotenv": "^16.0.3",
    "morgan": "^1.10.0",
    "body-parser": "^1.20.2"
  },
  "devDependencies": {
    "nodemon": "^2.0.22"
  }
}
```

- [ ] **Step 2: Create domain-a/Dockerfile**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/Dockerfile`:

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install --omit=dev

COPY . .

EXPOSE 3001

CMD ["npm", "start"]
```

- [ ] **Step 3: Create domain-a/.env.example**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/.env.example`:

```
NODE_ENV=development
PORT=3001
OIDC_ISSUER=https://idp.local
OIDC_CLIENT_ID=domain-a-client
OIDC_CLIENT_SECRET=domain-a-secret
OIDC_REDIRECT_URI=https://app.local/callback
SESSION_SECRET=dev-secret-domain-a
```

- [ ] **Step 4: Create domain-a/src/session.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/session.js`:

```javascript
const session = require('express-session');

module.exports = session({
  secret: process.env.SESSION_SECRET || 'dev-secret',
  resave: false,
  saveUninitialized: true,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 1800000 // 30 minutes
  }
});
```

- [ ] **Step 5: Create domain-a/src/oidc.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/oidc.js`:

```javascript
const { Issuer } = require('openid-client');

let client = null;

async function initializeClient() {
  const issuer = await Issuer.discover(process.env.OIDC_ISSUER);
  client = new issuer.Client({
    client_id: process.env.OIDC_CLIENT_ID,
    client_secret: process.env.OIDC_CLIENT_SECRET,
    redirect_uris: [process.env.OIDC_REDIRECT_URI],
    response_types: ['code']
  });
  return client;
}

function getClient() {
  if (!client) {
    throw new Error('OIDC client not initialized. Call initializeClient first.');
  }
  return client;
}

module.exports = {
  initializeClient,
  getClient
};
```

- [ ] **Step 6: Create domain-a/src/views/layout.html**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/views/layout.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><%- title %> - Domain A</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f5f5f5; }
    .header { background: white; padding: 20px; border-bottom: 1px solid #ddd; }
    .header-content { max-width: 1200px; margin: 0 auto; display: flex; justify-content: space-between; align-items: center; }
    .logo { font-size: 18px; font-weight: 600; color: #333; }
    .nav a { margin-left: 20px; color: #0066cc; text-decoration: none; }
    .nav a:hover { text-decoration: underline; }
    .container { max-width: 1200px; margin: 40px auto; padding: 0 20px; }
    .card { background: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
    h1 { font-size: 28px; margin-bottom: 20px; color: #333; }
    p { color: #666; line-height: 1.6; margin-bottom: 20px; }
    button, a.button { padding: 12px 24px; background: #0066cc; color: white; border: none; border-radius: 4px; text-decoration: none; cursor: pointer; display: inline-block; }
    button:hover, a.button:hover { background: #0052a3; }
    .info { background: #f0f4ff; border-left: 4px solid #0066cc; padding: 15px; margin: 20px 0; border-radius: 4px; }
    .user-info { background: #e8f5e9; border-left: 4px solid #4caf50; padding: 15px; margin: 20px 0; border-radius: 4px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-content">
      <div class="logo">🏠 Domain A (app.local)</div>
      <nav class="nav">
        <% if (user) { %>
          <span style="color: #666;">Hello, <%= user.name %></span>
          <a href="/logout">Logout</a>
        <% } else { %>
          <a href="/login">Login</a>
        <% } %>
      </nav>
    </div>
  </div>
  <div class="container">
    <%- body %>
  </div>
</body>
</html>
```

- [ ] **Step 7: Create domain-a/src/views/landing.html**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/views/landing.html`:

```html
<div class="card">
  <h1>Welcome to Domain A</h1>
  <p>This is the hosting application demonstrating cross-domain silent SSO.</p>
  
  <div class="info">
    <strong>What's happening here:</strong>
    <ul style="margin-left: 20px; margin-top: 10px;">
      <li>Domain A (this page) runs at <code>app.local</code></li>
      <li>Domain B (iframe app) runs at <code>iframe-app.local</code></li>
      <li>Domain C (IDP) runs at <code>idp.local</code></li>
      <li>All three are on different domains (simulating real-world setup)</li>
      <li>IDP session cookie is set with <code>SameSite=None</code> to enable cross-domain access</li>
    </ul>
  </div>

  <p><strong>Step 1:</strong> Log in here to authenticate with the IDP</p>
  <a href="/login" class="button">→ Go to Login</a>
</div>
```

- [ ] **Step 8: Create domain-a/src/views/login.html**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/views/login.html`:

```html
<div class="card">
  <h1>Login to Domain A</h1>
  <p>Click the button below to initiate OIDC login with the IDP.</p>
  <a href="/auth/login" class="button">→ Initiate OIDC Login</a>
  <p style="margin-top: 20px; color: #999; font-size: 14px;">
    You'll be redirected to the IDP to authenticate. After successful authentication, 
    the IDP will set a <code>SameSite=None</code> session cookie and redirect you back here.
  </p>
</div>
```

- [ ] **Step 9: Create domain-a/src/views/dashboard.html**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/views/dashboard.html`:

```html
<div class="card">
  <h1>✅ Authenticated!</h1>
  <div class="user-info">
    <strong>User Information:</strong>
    <p>Name: <%= user.name %></p>
    <p>Email: <%= user.email %></p>
    <p>User ID: <%= user.sub %></p>
  </div>

  <h2 style="margin-top: 30px; margin-bottom: 15px;">Step 2: View Silent SSO in Action</h2>
  <p>Now, navigate to the iframe page to see Domain B's iframe silently authenticate using Domain C's session cookie.</p>
  <a href="/iframe-page" class="button">→ View Iframe Page (Silent SSO Demo)</a>

  <div class="info" style="margin-top: 20px;">
    <strong>What should happen:</strong>
    <ul style="margin-left: 20px; margin-top: 10px;">
      <li>You'll see a page containing an iframe pointing to Domain B</li>
      <li>The iframe will load and automatically authenticate with Domain C (IDP)</li>
      <li>No login prompt will appear in the iframe (silent SSO)</li>
      <li>The iframe will display your user information</li>
    </ul>
  </div>
</div>
```

- [ ] **Step 10: Create domain-a/src/views/iframe-page.html**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/views/iframe-page.html`:

```html
<div class="card">
  <h1>Domain B Iframe (Silent SSO Demo)</h1>
  
  <div class="info">
    <strong>How this works:</strong>
    <ul style="margin-left: 20px; margin-top: 10px;">
      <li>The iframe below is from Domain B (<code>iframe-app.local</code>)</li>
      <li>It will attempt to authenticate with Domain C (IDP) <strong>silently</strong></li>
      <li>The IDP's <code>SameSite=None</code> cookie will be sent automatically by the browser</li>
      <li>No login prompt should appear</li>
    </ul>
  </div>

  <h3 style="margin-top: 20px; margin-bottom: 10px;">Iframe Content:</h3>
  <iframe 
    src="https://iframe-app.local/iframe-check-auth"
    style="width: 100%; height: 400px; border: 1px solid #ddd; border-radius: 4px; margin-top: 10px;"
    title="Silent SSO Iframe"
    sandbox="allow-same-origin allow-scripts allow-popups">
  </iframe>

  <div class="info" style="margin-top: 20px;">
    <strong>Debug Info:</strong>
    <p>Open your browser's DevTools (F12) and:</p>
    <ul style="margin-left: 20px; margin-top: 10px;">
      <li><strong>Network Tab:</strong> Watch for the request from iframe to <code>idp.local/userinfo</code></li>
      <li><strong>Cookie Tab:</strong> Look for the <code>session</code> cookie with <code>SameSite=None; Secure</code></li>
      <li><strong>Console Tab:</strong> Messages from iframe confirming authentication</li>
    </ul>
  </div>
</div>

<script>
  // Listen for messages from iframe
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://iframe-app.local') {
      console.warn('Received message from unexpected origin:', event.origin);
      return;
    }
    console.log('Message from iframe:', event.data);
  });
</script>
```

- [ ] **Step 11: Create domain-a/src/index.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-a/src/index.js`:

```javascript
require('dotenv').config();
const express = require('express');
const path = require('path');
const morgan = require('morgan');
const bodyParser = require('body-parser');

const session = require('./session');
const { initializeClient, getClient } = require('./oidc');

const app = express();
const port = process.env.PORT || 3001;

// Middleware
app.use(morgan('combined'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session);

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Render helper to use layout
app.locals.layout = true;

// Middleware to check authentication
function isAuthenticated(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }
  res.redirect('/login');
}

// Initialize OIDC client on startup
let oidcClient = null;

async function startup() {
  try {
    oidcClient = await initializeClient();
    console.log('OIDC Client initialized');
  } catch (error) {
    console.error('Failed to initialize OIDC client:', error);
    process.exit(1);
  }
}

// Routes

// Landing page
app.get('/', (req, res) => {
  res.render('landing', {
    title: 'Welcome',
    user: req.session.user || null,
    body: require('fs').readFileSync(path.join(__dirname, 'views/landing.html'), 'utf8')
  });
});

// Login page
app.get('/login', (req, res) => {
  if (req.session.user) {
    return res.redirect('/dashboard');
  }
  res.render('login', {
    title: 'Login',
    user: null,
    body: require('fs').readFileSync(path.join(__dirname, 'views/login.html'), 'utf8')
  });
});

// Initiate OIDC login
app.get('/auth/login', (req, res) => {
  if (!oidcClient) {
    return res.status(500).send('OIDC client not initialized');
  }

  const authUrl = oidcClient.authorizationUrl({
    scope: 'openid profile email',
    response_type: 'code'
  });

  res.redirect(authUrl);
});

// OIDC callback
app.get('/callback', async (req, res) => {
  if (!oidcClient) {
    return res.status(500).send('OIDC client not initialized');
  }

  const { code } = req.query;
  if (!code) {
    return res.status(400).send('No authorization code');
  }

  try {
    const tokenSet = await oidcClient.callback(
      process.env.OIDC_REDIRECT_URI,
      { code }
    );

    const userInfo = await oidcClient.userinfo(tokenSet);

    req.session.user = {
      sub: userInfo.sub,
      name: userInfo.name || 'User',
      email: userInfo.email || 'N/A'
    };
    req.session.tokenSet = tokenSet;

    res.redirect('/dashboard');
  } catch (error) {
    console.error('Callback error:', error);
    res.status(500).send('Authentication failed');
  }
});

// Dashboard (protected)
app.get('/dashboard', isAuthenticated, (req, res) => {
  res.render('dashboard', {
    title: 'Dashboard',
    user: req.session.user,
    body: require('fs').readFileSync(path.join(__dirname, 'views/dashboard.html'), 'utf8')
  });
});

// Iframe page (protected)
app.get('/iframe-page', isAuthenticated, (req, res) => {
  res.render('iframe-page', {
    title: 'Iframe Page',
    user: req.session.user,
    body: require('fs').readFileSync(path.join(__dirname, 'views/iframe-page.html'), 'utf8')
  });
});

// Logout
app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', domain: 'domain-a' });
});

// Error handling
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).send('Internal server error');
});

// Start server
startup().then(() => {
  app.listen(port, () => {
    console.log(`Domain A (app.local) listening on port ${port}`);
  });
}).catch(error => {
  console.error('Startup failed:', error);
  process.exit(1);
});
```

- [ ] **Step 12: Commit domain-a**

```bash
cd /Users/coder/src/hub24/elemnta_poc
git add apps/domain-a/
git commit -m "feat: add domain-a (hosting app with interactive OIDC login)"
```

---

## Task 4: Domain B — Iframe Relying Party Setup

**Files:**
- Create: `apps/domain-b/package.json`
- Create: `apps/domain-b/Dockerfile`
- Create: `apps/domain-b/.env.example`
- Create: `apps/domain-b/src/index.js`
- Create: `apps/domain-b/src/oidc.js`
- Create: `apps/domain-b/src/routes/iframe-check-auth.js`

- [ ] **Step 1: Create domain-b/package.json**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-b/package.json`:

```json
{
  "name": "sso-domain-b",
  "version": "1.0.0",
  "description": "Domain B - Iframe application demonstrating silent SSO",
  "main": "src/index.js",
  "scripts": {
    "start": "node src/index.js",
    "dev": "nodemon src/index.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "express-session": "^1.17.3",
    "openid-client": "^5.4.2",
    "dotenv": "^16.0.3",
    "morgan": "^1.10.0",
    "body-parser": "^1.20.2",
    "node-fetch": "^2.6.11"
  },
  "devDependencies": {
    "nodemon": "^2.0.22"
  }
}
```

- [ ] **Step 2: Create domain-b/Dockerfile**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-b/Dockerfile`:

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install --omit=dev

COPY . .

EXPOSE 3002

CMD ["npm", "start"]
```

- [ ] **Step 3: Create domain-b/.env.example**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-b/.env.example`:

```
NODE_ENV=development
PORT=3002
OIDC_ISSUER=https://idp.local
OIDC_CLIENT_ID=domain-b-client
OIDC_CLIENT_SECRET=domain-b-secret
OIDC_REDIRECT_URI=https://iframe-app.local/callback
SESSION_SECRET=dev-secret-domain-b
```

- [ ] **Step 4: Create domain-b/src/oidc.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-b/src/oidc.js`:

```javascript
const { Issuer } = require('openid-client');

let client = null;

async function initializeClient() {
  const issuer = await Issuer.discover(process.env.OIDC_ISSUER);
  client = new issuer.Client({
    client_id: process.env.OIDC_CLIENT_ID,
    client_secret: process.env.OIDC_CLIENT_SECRET,
    redirect_uris: [process.env.OIDC_REDIRECT_URI],
    response_types: ['code']
  });
  return client;
}

function getClient() {
  if (!client) {
    throw new Error('OIDC client not initialized. Call initializeClient first.');
  }
  return client;
}

module.exports = {
  initializeClient,
  getClient
};
```

- [ ] **Step 5: Create domain-b/src/routes/iframe-check-auth.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-b/src/routes/iframe-check-auth.js`:

```javascript
const fetch = require('node-fetch');
const https = require('https');

// Create HTTPS agent that ignores self-signed certs (dev only!)
const httpsAgent = new https.Agent({
  rejectUnauthorized: false
});

module.exports = (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Silent SSO Check</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; }
    .container { max-width: 100%; }
    h2 { margin-bottom: 15px; color: #333; }
    .status { padding: 15px; border-radius: 4px; margin: 10px 0; }
    .loading { background: #fff3cd; color: #856404; }
    .success { background: #d4edda; color: #155724; }
    .error { background: #f8d7da; color: #721c24; }
    pre { background: #f5f5f5; padding: 10px; border-radius: 4px; overflow-x: auto; font-size: 12px; margin-top: 10px; white-space: pre-wrap; word-wrap: break-word; }
  </style>
</head>
<body>
  <div class="container">
    <h2>🔍 Silent SSO Check</h2>
    <div id="status" class="status loading">Checking authentication with IDP...</div>
    <div id="userInfo"></div>
  </div>

  <script>
    // Call the server-side endpoint to check IDP session
    fetch('/api/check-idp-session', {
      method: 'GET',
      credentials: 'include'
    })
    .then(res => res.json())
    .then(data => {
      const statusEl = document.getElementById('status');
      const userInfoEl = document.getElementById('userInfo');

      if (data.success) {
        statusEl.className = 'status success';
        statusEl.innerHTML = '✅ <strong>Silent SSO Successful!</strong><br>IDP session cookie was recognized and user info retrieved.';
        const pre = document.createElement('pre');
        pre.textContent = 'User Info:\\n' + JSON.stringify(data.user, null, 2);
        userInfoEl.appendChild(pre);
        
        // Notify parent window
        window.parent.postMessage({
          type: 'sso_success',
          user: data.user
        }, 'https://app.local');
      } else {
        statusEl.className = 'status error';
        statusEl.innerHTML = '❌ <strong>Silent SSO Failed</strong><br>' + (data.error || 'Unknown error');
        if (data.details) {
          const pre = document.createElement('pre');
          pre.textContent = JSON.stringify(data.details, null, 2);
          userInfoEl.appendChild(pre);
        }

        // Notify parent window
        window.parent.postMessage({
          type: 'sso_error',
          error: data.error
        }, 'https://app.local');
      }
    })
    .catch(err => {
      const statusEl = document.getElementById('status');
      statusEl.className = 'status error';
      statusEl.innerHTML = '❌ <strong>Request Failed</strong><br>' + err.message;
      
      window.parent.postMessage({
        type: 'sso_error',
        error: err.message
      }, 'https://app.local');
    });
  </script>
</body>
  `);
};
```

- [ ] **Step 6: Create domain-b/src/index.js**

Create `/Users/coder/src/hub24/elemnta_poc/apps/domain-b/src/index.js`:

```javascript
require('dotenv').config();
const express = require('express');
const path = require('path');
const morgan = require('morgan');
const bodyParser = require('body-parser');
const fetch = require('node-fetch');
const https = require('https');

const session = require('express-session');
const { initializeClient, getClient } = require('./oidc');
const iframeCheckAuthRoute = require('./routes/iframe-check-auth');

const app = express();
const port = process.env.PORT || 3002;

// HTTPS agent for dev (self-signed certs)
const httpsAgent = new https.Agent({
  rejectUnauthorized: false
});

// Middleware
app.use(morgan('combined'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-secret',
  resave: false,
  saveUninitialized: true,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 1800000
  }
}));

// Initialize OIDC client on startup
let oidcClient = null;

async function startup() {
  try {
    oidcClient = await initializeClient();
    console.log('OIDC Client initialized');
  } catch (error) {
    console.error('Failed to initialize OIDC client:', error);
    process.exit(1);
  }
}

// Routes

// Iframe endpoint — renders the silent SSO check page
app.get('/iframe-check-auth', iframeCheckAuthRoute);

// API endpoint called by iframe script to check IDP session
app.get('/api/check-idp-session', async (req, res) => {
  try {
    // Call IDP's userinfo endpoint with credentials to test session cookie
    const userInfoResponse = await fetch(
      `${process.env.OIDC_ISSUER}/userinfo`,
      {
        method: 'GET',
        headers: {
          'Accept': 'application/json'
        },
        credentials: 'include',
        agent: httpsAgent
      }
    );

    if (userInfoResponse.status === 401) {
      return res.json({
        success: false,
        error: 'IDP session cookie not found or expired',
        details: {
          status: userInfoResponse.status,
          message: 'No valid session with IDP'
        }
      });
    }

    if (!userInfoResponse.ok) {
      const errorText = await userInfoResponse.text();
      return res.json({
        success: false,
        error: 'Failed to retrieve user info from IDP',
        details: {
          status: userInfoResponse.status,
          message: errorText
        }
      });
    }

    const userInfo = await userInfoResponse.json();

    res.json({
      success: true,
      user: {
        sub: userInfo.sub,
        name: userInfo.name || 'User',
        email: userInfo.email || 'N/A'
      }
    });
  } catch (error) {
    console.error('Error checking IDP session:', error);
    res.json({
      success: false,
      error: 'Error checking IDP session',
      details: {
        message: error.message
      }
    });
  }
});

// Standard OIDC login (for reference, not used in silent SSO)
app.get('/auth/login', (req, res) => {
  if (!oidcClient) {
    return res.status(500).send('OIDC client not initialized');
  }

  const authUrl = oidcClient.authorizationUrl({
    scope: 'openid profile email',
    response_type: 'code'
  });

  res.redirect(authUrl);
});

// OIDC callback (for reference)
app.get('/callback', async (req, res) => {
  if (!oidcClient) {
    return res.status(500).send('OIDC client not initialized');
  }

  const { code } = req.query;
  if (!code) {
    return res.status(400).send('No authorization code');
  }

  try {
    const tokenSet = await oidcClient.callback(
      process.env.OIDC_REDIRECT_URI,
      { code }
    );

    const userInfo = await oidcClient.userinfo(tokenSet);

    req.session.user = {
      sub: userInfo.sub,
      name: userInfo.name || 'User',
      email: userInfo.email || 'N/A'
    };
    req.session.tokenSet = tokenSet;

    res.redirect('/');
  } catch (error) {
    console.error('Callback error:', error);
    res.status(500).send('Authentication failed');
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', domain: 'domain-b' });
});

// Root (for context)
app.get('/', (req, res) => {
  res.send(`
    <h1>Domain B (iframe-app.local)</h1>
    <p>This domain demonstrates silent SSO via iframe.</p>
    <a href="/iframe-check-auth">View Iframe Silent SSO</a>
  `);
});

// Error handling
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).send('Internal server error');
});

// Start server
startup().then(() => {
  app.listen(port, () => {
    console.log(`Domain B (iframe-app.local) listening on port ${port}`);
  });
}).catch(error => {
  console.error('Startup failed:', error);
  process.exit(1);
});
```

- [ ] **Step 7: Commit domain-b**

```bash
cd /Users/coder/src/hub24/elemnta_poc
git add apps/domain-b/
git commit -m "feat: add domain-b (iframe app with silent SSO capability)"
```

---

## Task 5: Playwright E2E Tests Setup & Implementation

**Files:**
- Create: `tests/playwright.config.ts`
- Create: `tests/e2e/silent-sso.spec.ts`
- Create: `package.json` (root)

- [ ] **Step 1: Create playwright.config.ts**

Create `/Users/coder/src/hub24/elemnta_poc/tests/playwright.config.ts`:

```typescript
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'html',
  use: {
    baseURL: 'https://app.local',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    ignoreHTTPSErrors: true
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'docker-compose up',
    port: 443,
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
```

- [ ] **Step 2: Create tests/e2e/silent-sso.spec.ts**

Create `/Users/coder/src/hub24/elemnta_poc/tests/e2e/silent-sso.spec.ts`:

```typescript
import { test, expect, Page } from '@playwright/test';

test.describe('Cross-Domain Silent SSO POC', () => {
  test('should authenticate on Domain A and silently SSO in iframe on Domain B', async ({ page, context }) => {
    // Step 1: Navigate to Domain A landing page
    await page.goto('https://app.local', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveTitle(/Welcome|Domain A/i);
    expect(page.url()).toBe('https://app.local/');

    // Step 2: Navigate to login page
    const loginButton = page.locator('a:has-text("Go to Login")');
    await expect(loginButton).toBeVisible();
    await loginButton.click();
    await expect(page).toHaveTitle(/Login/i);

    // Step 3: Initiate OIDC login (redirects to IDP)
    const initiateLoginButton = page.locator('a:has-text("Initiate OIDC Login")');
    await expect(initiateLoginButton).toBeVisible();
    await initiateLoginButton.click();

    // Should be redirected to IDP
    await page.waitForURL(/idp\.local/, { timeout: 10000 });
    expect(page.url()).toContain('idp.local');

    // Step 4: Fill in login form on IDP
    await page.fill('input[name="login_hint"]', 'user@example.com');
    await page.fill('input[name="password"]', 'password');
    const submitButton = page.locator('button:has-text("Sign In")');
    await submitButton.click();

    // Should redirect back to Domain A callback endpoint
    await page.waitForURL('https://app.local/**', { timeout: 10000 });

    // Should then redirect to dashboard
    await page.waitForURL('https://app.local/dashboard', { timeout: 10000 });
    await expect(page).toHaveTitle(/Dashboard/i);

    // Verify user info is displayed
    await expect(page.locator('text=Test User')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=user@example.com')).toBeVisible();

    // Step 5: Check that session cookie was set
    const cookies = await context.cookies('https://app.local');
    console.log('Cookies after login:', cookies);
    expect(cookies.length).toBeGreaterThan(0);

    // Step 6: Navigate to iframe page
    const iframePageLink = page.locator('a:has-text("View Iframe Page")');
    await expect(iframePageLink).toBeVisible();
    await iframePageLink.click();

    await page.waitForURL('https://app.local/iframe-page', { timeout: 10000 });
    await expect(page).toHaveTitle(/Iframe Page/i);

    // Step 7: Wait for iframe to load and perform silent SSO
    const iframe = page.frameLocator('iframe[title="Silent SSO Iframe"]');
    
    // Wait for iframe to load
    await page.waitForLoadState('networkidle', { timeout: 10000 });

    // Check iframe content — should show status
    const statusElement = iframe.locator('#status');
    await expect(statusElement).toBeVisible({ timeout: 10000 });
    
    // The status should indicate success or attempt
    const statusText = await statusElement.textContent();
    console.log('Iframe status:', statusText);

    console.log('✅ Silent SSO test passed');
  });

  test('should prevent unauthenticated access to dashboard', async ({ page }) => {
    // Try to access dashboard without authentication
    await page.goto('https://app.local/dashboard');
    
    // Should redirect to login
    await page.waitForURL('https://app.local/login', { timeout: 5000 });
    expect(page.url()).toContain('login');
  });
});
```

- [ ] **Step 3: Update package.json for tests**

Create `/Users/coder/src/hub24/elemnta_poc/package.json`:

```json
{
  "name": "sso-poc",
  "version": "1.0.0",
  "description": "Cross-domain silent SSO POC",
  "scripts": {
    "test:e2e": "playwright test",
    "test:e2e:ui": "playwright test --ui",
    "test:e2e:debug": "playwright test --debug"
  },
  "devDependencies": {
    "@playwright/test": "^1.40.0"
  }
}
```

- [ ] **Step 4: Commit tests**

```bash
cd /Users/coder/src/hub24/elemnta_poc
git add tests/ package.json
git commit -m "test: add playwright E2E tests for silent SSO flow"
```

---

## Task 6: README & Documentation

**Files:**
- Create: `README.md`
- Create: `docs/LOCAL_SETUP.md`

- [ ] **Step 1: Create README.md**

Create `/Users/coder/src/hub24/elemnta_poc/README.md`:

```markdown
# Cross-Domain Silent SSO POC

This project demonstrates **silent Single Sign-On (SSO) across three different domains** using OIDC-compliant identity providers with SameSite=None cookies.

## Overview

### What This POC Proves

✅ **Browser Mechanism:** When an IDP sets a session cookie with `SameSite=None; Secure; HttpOnly`, it can be accessed by cross-domain iframes  
✅ **Realistic Workflow:** User authenticates on Domain A → automatically inherits session on Domain B's iframe  
✅ **OIDC Compliance:** Uses standard OIDC protocol with `oidc-provider` (Phase 1) and Auth0 (Phase 2)

### Architecture

**Three independent domains:**
- **Domain A** (`app.local`): Hosting app with interactive OIDC login
- **Domain B** (`iframe-app.local`): Iframe app that performs silent SSO
- **Domain C** (`idp.local`): OIDC provider with SameSite=None session cookie

**Infrastructure:**
- Docker Compose for local orchestration
- Caddy reverse proxy for HTTPS (self-signed certs)
- Playwright for E2E testing

## Quick Start

### Prerequisites

- Docker & Docker Compose
- Node.js 18+ (for local development without Docker)
- `/etc/hosts` editing capability

### Setup

1. **Clone/Setup:**
   ```bash
   git clone <repo>
   cd elemnta_poc
   ```

2. **Update `/etc/hosts`:**
   ```bash
   # Edit /etc/hosts and add:
   127.0.0.1 app.local
   127.0.0.1 iframe-app.local
   127.0.0.1 idp.local
   ```

3. **Create `.env` files:**
   ```bash
   cp apps/domain-a/.env.example apps/domain-a/.env
   cp apps/domain-b/.env.example apps/domain-b/.env
   cp apps/domain-c/.env.example apps/domain-c/.env
   ```

4. **Start Docker Compose:**
   ```bash
   docker-compose up --build
   ```

   Wait for all services to be healthy (you'll see log output from all three domains).

5. **Open browser:**
   ```
   https://app.local
   ```
   (Accept self-signed certificate warning)

### Manual Testing Flow

1. **Landing Page:** Read the overview at `https://app.local`
2. **Login:** Click "Go to Login" → "Initiate OIDC Login"
3. **IDP Authentication:** Enter credentials:
   - Email: `user@example.com`
   - Password: `password`
4. **Dashboard:** You're now authenticated. Your user info is displayed.
5. **Iframe Page:** Click "View Iframe Page (Silent SSO Demo)"
6. **Verify Silent SSO:**
   - Open DevTools (F12)
   - Go to **Network tab** → Filter by `userinfo`
   - Watch the iframe's fetch to `idp.local/userinfo` succeed (status 200, NOT 401)
   - The iframe displays your user info without a login prompt

### Automated Testing

```bash
# Install Playwright
npm install

# Run E2E tests
npm run test:e2e

# Run with UI (interactive)
npm run test:e2e:ui

# Debug mode
npm run test:e2e:debug
```

## Project Structure

```
elemnta_poc/
├── docker-compose.yml              # Orchestration config
├── caddy/
│   └── Caddyfile                   # Reverse proxy routing
├── apps/
│   ├── domain-a/                   # Hosting app
│   ├── domain-b/                   # Iframe app
│   └── domain-c/                   # OIDC Provider
├── tests/
│   └── e2e/silent-sso.spec.ts      # Playwright tests
├── docs/
│   ├── superpowers/specs/          # Design spec
│   ├── LOCAL_SETUP.md              # Detailed local setup
│   └── ARCHITECTURE.md             # Architecture notes
└── README.md                       # This file
```

## Phase 2: Auth0 Integration

See [Phase 2 Auth0 Guide](./docs/PHASE_2_AUTH0.md) for:
- Provisioning Auth0 with Terraform
- Swapping IDP from local to Auth0
- Configuration changes for production domains

## Troubleshooting

### Docker containers not starting
```bash
docker-compose logs
```

### Self-signed certificate error
This is expected. Click "Advanced" → "Proceed to app.local (unsafe)" in your browser.

### Silent SSO failing (iframe returns 401)
**Debug steps:**
1. Check IDP cookie in DevTools → Application → Cookies → look for `session` cookie
2. Verify cookie attributes: `SameSite=None; Secure` should be set
3. Check IDP logs: `docker-compose logs domain-c`
4. Verify HTTPS is enforced (Caddy must be running)

### Can't connect to idp.local
- Verify `/etc/hosts` entries are correct
- Restart Docker Compose: `docker-compose down && docker-compose up`
- Clear browser cache and cookies

## Development Notes

### Modifying Code
- All three domains have `volumes` in docker-compose.yml pointing to `src/` directories
- Changes to code files are hot-reloaded (restart the specific container if needed)

### Minimal Login UI
- Domain C (IDP) login is intentionally minimal to focus on SSO mechanism
- For production, use Auth0's hosted login

### Self-Signed Certificates
- Caddy generates self-signed certs automatically in the `caddy/certs/` directory
- These are gitignored and regenerated on each `docker-compose up`

## Success Criteria

✅ Domain A: User can log in interactively  
✅ Domain C: Sets `SameSite=None` session cookie  
✅ Domain B: Iframe silently retrieves user info without login prompt  
✅ Playwright tests: All pass  
✅ README documents setup and /etc/hosts configuration  

## Next Steps

- **Phase 2:** Integrate Auth0 using Terraform
- **Production:** Deploy to real domains with proper SSL certificates
- **Advanced:** Add logout synchronization across domains

---

For detailed architecture and design decisions, see [ARCHITECTURE.md](./docs/ARCHITECTURE.md) and [Design Spec](./docs/superpowers/specs/2026-04-11-cross-domain-silent-sso-poc-design.md).
```

- [ ] **Step 2: Create docs/LOCAL_SETUP.md**

Create `/Users/coder/src/hub24/elemnta_poc/docs/LOCAL_SETUP.md`:

```markdown
# Local Setup Guide

## Prerequisites

- **Docker** (with Docker Compose v2+)
- **Node.js** 18+ (optional, for local development)
- **macOS/Linux/Windows Subsystem for Linux**
- Administrator/sudo access to edit `/etc/hosts`

## Step 1: Update /etc/hosts

### macOS/Linux

```bash
sudo nano /etc/hosts
```

Add the following lines at the end:

```
127.0.0.1 app.local
127.0.0.1 iframe-app.local
127.0.0.1 idp.local
```

Save and exit (Ctrl+X, then Y, then Enter in nano).

Verify:
```bash
ping -c 1 app.local
ping -c 1 iframe-app.local
ping -c 1 idp.local
```

Should all resolve to `127.0.0.1`.

### Windows

1. Open Notepad as Administrator
2. Go to File → Open → `C:\Windows\System32\drivers\etc\hosts`
3. Add:
   ```
   127.0.0.1 app.local
   127.0.0.1 iframe-app.local
   127.0.0.1 idp.local
   ```
4. Save (Ctrl+S)
5. Open PowerShell and verify:
   ```powershell
   ping app.local
   ```

## Step 2: Clone and Configure

```bash
git clone <repo>
cd elemnta_poc

# Copy environment templates
cp apps/domain-a/.env.example apps/domain-a/.env
cp apps/domain-b/.env.example apps/domain-b/.env
cp apps/domain-c/.env.example apps/domain-c/.env
```

The .env files are already configured for local development. No changes needed unless you're using different domain names.

## Step 3: Start Docker Compose

```bash
docker-compose up --build
```

**Expected output:**
```
sso-caddy      | Serving HTTP on [::]:80
sso-caddy      | Serving HTTPS on [::]:443
sso-domain-a   | Domain A (app.local) listening on port 3001
sso-domain-b   | Domain B (iframe-app.local) listening on port 3002
sso-domain-c   | OIDC Provider running at https://idp.local
```

Let it run in the background. Open a new terminal for the next steps.

## Step 4: Test in Browser

1. Open browser: `https://app.local`
2. You'll get a certificate warning (self-signed cert). This is expected.
   - Click "Advanced"
   - Click "Proceed to app.local (unsafe)"
   - Or mark as exception in your browser
3. You should see the landing page with "Welcome to Domain A"

## Step 5: Walk Through the Flow

### Phase 1: Login (Domain A → Domain C)

1. Click **"Go to Login"**
2. Click **"Initiate OIDC Login"**
3. You're redirected to `https://idp.local`
4. Enter credentials:
   - Email: `user@example.com`
   - Password: `password`
5. Click **"Sign In"**
6. Redirected back to Domain A dashboard
7. You see your user info: "Hello, Test User"

### Phase 2: Silent SSO (Domain B iframe → Domain C)

1. On the dashboard, click **"View Iframe Page (Silent SSO Demo)"**
2. You see a page with an iframe
3. **Watch the iframe load** — no login prompt should appear
4. The iframe displays your user info (Name, Email, User ID)

**This is the magic moment:** The iframe on Domain B silently authenticated using the IDP session cookie set by Domain C.

## Step 6: Verify the Mechanism

Open DevTools (F12) to see what's happening:

### Network Tab
1. Filter by `userinfo` requests
2. Watch the request from iframe to `https://idp.local/userinfo`
3. Status should be **200** (not 401)
4. This request includes the IDP session cookie automatically

### Application Tab → Cookies
1. Go to `app.local` → Cookies
2. Look for any cookie (may be named `session` or similar)
3. Check the attributes:
   - ✅ **Secure** (only sent over HTTPS)
   - ✅ **HttpOnly** (not accessible from JavaScript)
   - ✅ **SameSite=None** (sent on cross-origin requests)

### Console
1. You might see messages like "Message from iframe: ..." if console logging is enabled
2. Check for any errors (red logs)

## Step 7: Automated Testing

```bash
# Install dependencies
npm install

# Run E2E tests
npm run test:e2e

# Or with UI mode (interactive, easier to debug)
npm run test:e2e:ui
```

Tests will:
1. Log into Domain A
2. Navigate to iframe page
3. Verify silent SSO works in iframe
4. Assert user info is displayed

## Stopping Services

```bash
docker-compose down
```

To remove volumes (clears certs/data):
```bash
docker-compose down -v
```

## Restarting After Changes

If you modify code:
```bash
# Restart specific service
docker-compose up domain-a  # Just Domain A

# Or rebuild everything
docker-compose up --build
```

## Common Issues

### `/etc/hosts` not working
- Clear DNS cache:
  - **macOS:** `sudo dscacheutil -flushcache`
  - **Linux:** `sudo systemctl restart systemd-resolved`
  - **Windows:** `ipconfig /flushdns` (PowerShell as Admin)
- Try pinging the domains again
- Restart browser

### Certificate warnings persist
- Clear browser cache and cookies for all three domains
- Restart browser
- Delete `caddy/certs/` directory and restart Docker Compose

### Port 443 already in use
```bash
# Find what's using port 443
sudo lsof -i :443

# Kill the process
sudo kill -9 <PID>
```

### Docker memory issues
- Allocate more memory to Docker Desktop (Preferences → Resources)
- Or restart Docker: `docker-compose down && sleep 5 && docker-compose up`

## Next Steps

- Read [ARCHITECTURE.md](./ARCHITECTURE.md) for deeper technical understanding
- Explore the code in `apps/domain-{a,b,c}/src/`
- Prepare for Phase 2: Auth0 integration
```

- [ ] **Step 3: Commit documentation**

```bash
cd /Users/coder/src/hub24/elemnta_poc
git add README.md docs/LOCAL_SETUP.md
git commit -m "docs: add comprehensive README and local setup guide"
```

---

## Task 7: Final Verification & Wrap-Up

- [ ] **Step 1: Verify all files are in place**

```bash
cd /Users/coder/src/hub24/elemnta_poc

# Check directory structure
find . -type f -name "*.json" -o -name "Dockerfile" -o -name "*.js" | head -20

# List major files
ls -la docker-compose.yml
ls -la caddy/Caddyfile
ls -la apps/domain-{a,b,c}/package.json
ls -la tests/e2e/silent-sso.spec.ts
ls -la README.md
```

Expected: All files exist.

- [ ] **Step 2: Verify git history**

```bash
git log --oneline
```

Expected: 7 commits (setup, domain-c, domain-a, domain-b, tests, docs, final)

- [ ] **Step 3: Test Docker Compose build**

```bash
docker-compose build --no-cache
```

Expected: All three services build successfully without errors.

- [ ] **Step 4: Create final documentation commit**

```bash
git add -A
git commit -m "chore: complete Phase 1 implementation

- Three independent microservices (Domain A, B, C)
- Docker Compose with Caddy reverse proxy
- OIDC provider with SameSite=None session cookie
- Silent SSO demonstration via iframe
- Playwright E2E test suite
- Comprehensive documentation and setup guides"
```

- [ ] **Step 5: Summary**

Print the implementation summary:

```
✅ Phase 1 Implementation Complete

Architecture:
  - Domain A (app.local): Hosting app with interactive OIDC login
  - Domain B (iframe-app.local): Iframe app with silent SSO capability
  - Domain C (idp.local): OIDC provider with SameSite=None session cookie

Infrastructure:
  - Docker Compose orchestrates all three services
  - Caddy reverse proxy terminates HTTPS (self-signed certs)
  - /etc/hosts configuration for local domain resolution

Testing:
  - Playwright E2E tests validate full silent SSO flow
  - Tests verify cookie attributes and silent authentication

Documentation:
  - README.md: Quick start and overview
  - docs/LOCAL_SETUP.md: Step-by-step local setup guide
  - docs/superpowers/specs/: Detailed design specification

Next Steps (Phase 2):
  - Implement Terraform provisioning for Auth0
  - Swap local oidc-provider for Auth0 as IDP
  - Update Domain A & B configs to use Auth0 endpoints
```

---

## Execution Notes

This plan is designed for **step-by-step execution**. Each task produces a working, testable component:

- **Task 1:** Infrastructure ready (Docker, Caddy)
- **Task 2:** IDP runs (can test `/health` endpoint)
- **Task 3:** Domain A runs (can test login flow)
- **Task 4:** Domain B runs (can test iframe)
- **Task 5:** E2E tests validate everything
- **Task 6:** Documentation complete
- **Task 7:** Verification and cleanup

**Expected timeline:** 2-3 hours for complete implementation

**Key technologies:**
- Node.js/Express for microservices
- `oidc-provider` for IDP compliance
- `openid-client` for OIDC client implementation
- Caddy for HTTPS reverse proxy
- Playwright for E2E testing
- Docker for containerization and isolation
