# Local Development Setup Guide

## Step 1: Update /etc/hosts

### macOS/Linux
```bash
sudo nano /etc/hosts
```

Add:
```
127.0.0.1 app.local
127.0.0.1 iframe-app.local
127.0.0.1 idp.local
```

Verify:
```bash
ping -c 1 app.local
ping -c 1 iframe-app.local
ping -c 1 idp.local
```

### Windows

1. Open Notepad as Administrator
2. Open `C:\Windows\System32\drivers\etc\hosts`
3. Add the three domain entries
4. Save

## Step 2: Clone & Configure

```bash
git clone <repo>
cd elemnta_poc

# Copy environment templates
cp apps/domain-a/.env.example apps/domain-a/.env
cp apps/domain-b/.env.example apps/domain-b/.env
cp apps/domain-c/.env.example apps/domain-c/.env
```

## Step 3: Start Docker Compose

```bash
docker-compose up --build
```

Expected output:
```
sso-caddy      | Serving HTTPS on [::]:443
sso-domain-a   | Domain A (app.local) listening on port 3001
sso-domain-b   | Domain B (iframe-app.local) listening on port 3002
sso-domain-c   | OIDC Provider running at https://idp.local
```

## Step 4: Test in Browser

1. Open: https://app.local
2. Accept self-signed cert warning
3. Click "Go to Login"
4. Click "Initiate OIDC Login"
5. Login with: user@example.com / password
6. View dashboard with user info
7. Click "View Iframe Page"
8. Watch iframe load and display user info silently

## Step 5: Automated Testing

```bash
# Install Playwright
npm install

# Run E2E tests
npm run test:e2e

# Interactive mode
npm run test:e2e:ui
```

## Stopping Services

```bash
docker-compose down
```

## Common Issues

### Port 443 already in use
```bash
sudo lsof -i :443
sudo kill -9 <PID>
```

### Docker memory issues
Allocate more memory to Docker Desktop (Preferences → Resources)

### Persistent certificate errors
```bash
rm -rf caddy/certs/
docker-compose down
docker-compose up
```
