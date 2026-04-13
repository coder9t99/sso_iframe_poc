# Cross-Domain Silent SSO — POC

A proof-of-concept demonstrating how the **SameSite cookie attribute** on an Identity Provider (IDP) session cookie determines whether silent Single Sign-On (SSO) works across different browser contexts.

Three runnable scenarios are provided, each using Docker Compose:

| Scenario | Domains | `SameSite` | Silent SSO |
|---|---|---|---|
| [1. Cross-domain, `SameSite=None`](#scenario-1-cross-domain-samesitenone) | `*.local` (different eTLD+1) | `None` | ✅ Works |
| [2. Cross-domain, `SameSite=Lax`](#scenario-2-cross-domain-samesitelax) | `*.local` (different eTLD+1) | `Lax` | ❌ Fails |
| [3. First-party domains, `SameSite=Lax`](#scenario-3-first-party-domains-samesitelax) | `*.site.local` (same eTLD+1) | `Lax` | ✅ Works |

---

## How Cookies Affect Silent SSO

### The flow

When a user logs in, the IDP sets a **session cookie** on its own domain. Silent SSO works by reusing that session: when another application needs to authenticate the user, it redirects silently to the IDP (`prompt=none`). If the browser sends the IDP session cookie along with that request, the IDP recognises the user and issues tokens without showing a login prompt.

The `SameSite` attribute controls when the browser sends cookies:

```
SameSite=Strict  — Only sent for same-site requests (same domain, same scheme)
SameSite=Lax     — Sent for same-site requests AND top-level cross-site navigations
SameSite=None    — Sent for all requests, including cross-site sub-navigations (requires Secure)
```

### Why this matters for iframes

Silent SSO often happens inside an **iframe** or via a redirect chain that originates from an iframe. Consider:

```
Top-level page:   app.local          (domain A)
├── iframe src:   iframe-app.local   (domain B)
│   └── redirects to: idp.local     (IDP, domain C)
```

When the browser follows the redirect from `iframe-app.local` → `idp.local`, this is a **cross-site sub-navigation** — not a top-level navigation. The `SameSite` rules apply as follows:

| Cookie on `idp.local` | Sent during cross-site iframe navigation? | Silent SSO result |
|---|---|---|
| `SameSite=None; Secure` | ✅ Yes — explicitly allows cross-site | ✅ IDP recognises session |
| `SameSite=Lax` | ❌ No — only top-level navigations qualify | ❌ `login_required` |
| `SameSite=Strict` | ❌ No | ❌ `login_required` |

### The first-party exception

`SameSite` uses the concept of a **"site"** (registrable domain, i.e. eTLD+1), not "origin". Cookies are considered "same-site" if the eTLD+1 of the request matches the eTLD+1 of the cookie's domain.

- `app.local` and `idp.local` are **different sites** — `SameSite=Lax` blocks cross-site cookie access.
- `app.site.local` and `idp.site.local` share the same eTLD+1 (`site.local`) — they are the **same site**. `SameSite=Lax` is not a barrier.

This is why Scenario 3 (`*.site.local`) works with `SameSite=Lax`: all parties share a first-party domain.

---

## Architecture

```
Browser
│
├── app.local  (Domain A — host application)
│   ├── /login        → triggers OIDC login with IDP
│   └── /iframe-page  → embeds iframe-app.local to demo silent SSO
│
├── iframe-app.local  (Domain B — iframe application)
│   ├── /iframe-check-auth  → initiates silent OIDC auth (prompt=none)
│   └── /callback           → receives authorization code, shows result in iframe
│
└── idp.local  (Domain C — OIDC Identity Provider)
    ├── /auth              → OIDC authorization endpoint
    ├── /token             → token exchange
    ├── /interaction/:uid  → custom login form
    └── /session/check     → lightweight cross-origin session probe
```

---

## Prerequisites

### 1. Install Docker

**macOS / Linux:** Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) or the Docker Engine + Compose plugin.

```bash
# Verify
docker --version
docker compose version
```

**Windows:** Install [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/). Enable the WSL 2 backend when prompted.

```powershell
# Verify (PowerShell)
docker --version
docker compose version
```

### 2. Edit your hosts file

Add local DNS entries so the browser resolves the POC domains to `127.0.0.1`.

**macOS / Linux**
```bash
sudo nano /etc/hosts
```

**Windows** — open Notepad as Administrator:
```
Start → search "Notepad" → right-click → Run as administrator
File → Open → C:\Windows\System32\drivers\etc\hosts
```

Add these lines at the bottom of the file:

```
# Cross-domain SSO POC (Scenarios 1 & 2)
127.0.0.1  app.local
127.0.0.1  iframe-app.local
127.0.0.1  idp.local

# First-party domain SSO POC (Scenario 3)
127.0.0.1  app.site.local
127.0.0.1  iframe.site.local
127.0.0.1  idp.site.local
```

Save and close. Verify:

```bash
# macOS / Linux
ping -c 1 app.local

# Windows (PowerShell)
ping app.local
```

### 3. Certificate warnings

Caddy generates a self-signed certificate for each local domain. When your browser shows a security warning, click **Advanced → Proceed to site**. The POC works either way. You can also import Caddy's local root CA into your system trust store to suppress the warning.

---

## Scenario 1: Cross-domain, `SameSite=None`

**Expected result:** Silent SSO ✅ works — the IDP session cookie travels cross-site.

### Run

```bash
docker compose up
```

### Test

1. Open **https://app.local** in your browser
2. Click **Login** → **Initiate OIDC Login**
3. On the IDP login form enter:
   - Email: `user@example.com`
   - Password: `password`
4. You are redirected back to `app.local` and shown the dashboard
5. Click **Iframe Demo** (or go to `https://app.local/iframe-page`)
6. The iframe loads `iframe-app.local` and **silently authenticates** — no login prompt appears
7. The iframe displays the authenticated user's details

**Why it works:** The IDP session cookie is set with `SameSite=None; Secure`. When the iframe redirects to `idp.local` with `prompt=none`, the browser includes the IDP cookie even though the request crosses site boundaries. The IDP recognises the session and issues tokens without interaction.

**Verify in DevTools (F12 → Application → Cookies → `https://idp.local`):**
- Look for a `_session` cookie — `SameSite: None`

### Stop

```bash
docker compose down
```

---

## Scenario 2: Cross-domain, `SameSite=Lax`

**Expected result:** Silent SSO ❌ fails with `login_required`.

### Run

```bash
docker compose -f docker-compose.samesite-lax.yml up
```

> **Clear your browser cookies** for `app.local`, `iframe-app.local`, and `idp.local` before testing to avoid carry-over from Scenario 1.

### Test

1. Open **https://app.local** and log in as above
2. Go to `https://app.local/iframe-page`
3. The iframe displays **"Silent SSO Failed: login_required"**

**Why it fails:** The IDP session cookie now has `SameSite=Lax`. When the iframe redirects to `idp.local`, the browser withholds the cookie — this is a cross-site sub-navigation, not a top-level navigation, so `Lax` restrictions apply. The IDP sees no session and returns `login_required`.

**Verify in DevTools (F12 → Network → filter by `idp.local`):**
- Find `GET /auth?...&prompt=none`
- In the **Cookies** tab, the `_session` cookie is absent from the request headers
- The response redirects to the callback with `error=login_required`

### Stop

```bash
docker compose -f docker-compose.samesite-lax.yml down
```

---

## Scenario 3: First-party domains, `SameSite=Lax`

**Expected result:** Silent SSO ✅ works — all three services share `site.local` as their registrable domain.

> Requires the `*.site.local` entries in your hosts file (see [Prerequisites](#2-edit-your-hosts-file)).

### Run

```bash
docker compose -f docker-compose.first-party-domain.yml up
```

> **Clear your browser cookies** before testing.

### Test

1. Open **https://app.site.local** in your browser
2. Click **Login** → **Initiate OIDC Login**
3. Log in with `user@example.com` / `password`
4. Go to the Iframe Demo page (`https://app.site.local/iframe-page`)
5. The iframe loads `https://iframe.site.local/iframe-check-auth` and **silently authenticates** — no login prompt

**Why it works:** `app.site.local`, `iframe.site.local`, and `idp.site.local` all share the registrable domain `site.local`. The browser considers requests between them as **same-site**, so `SameSite=Lax` cookies from `idp.site.local` are sent when the iframe navigates to it — even though the subdomain differs.

**Verify in DevTools (F12 → Application → Cookies → `https://idp.site.local`):**
- Look for a `_session` cookie — `SameSite: Lax` (yet silent SSO still works)

### Stop

```bash
docker compose -f docker-compose.first-party-domain.yml down
```

---

## Scenario 4: Auth0 IDP, `SameSite=None`

**Expected result:** Silent SSO ✅ works — Auth0 handles session management with `SameSite=None` cookies, enabling cross-domain silent SSO.

### Prerequisites

**See [AUTH0-SETUP.md](./AUTH0-SETUP.md)** for detailed step-by-step instructions on:
- Creating an Auth0 account and application
- Configuring callback URLs and CORS origins in Auth0
- Obtaining your Auth0 credentials (domain, client ID, client secret)
- Updating `docker-compose.auth0.yml` with your credentials

### Run

```bash
docker compose -f docker-compose.auth0.yml up
```

### Test

1. Open **https://app.local** in your browser
2. Click **Login** → **Initiate OIDC Login**
3. You are redirected to **Auth0's Universal Login** — log in with your Auth0 account
4. After successful authentication, you are redirected back to `app.local` and shown the dashboard
5. Click **Iframe Demo** (or go to `https://app.local/iframe-page`)
6. The iframe loads `iframe-app.local` and **silently authenticates** — no Auth0 login prompt appears
7. The iframe displays the authenticated user's details

**Why it works:** Auth0's session cookies are configured with `SameSite=None; Secure` by default to support cross-origin use. When the iframe redirects to Auth0 with `prompt=none` (silent auth), the browser sends the Auth0 session cookie even though `app.local` and `iframe-app.local` are different eTLD+1 domains.

⚠️ **Browser Compatibility Note:** Silent SSO with cross-domain cookies works in **Chrome/Edge but NOT in Safari or Firefox**. Safari's Intelligent Tracking Prevention (ITP) and Firefox's Enhanced Tracking Protection (ETP) block third-party cookies even with `SameSite=None; Secure` unless the user has interacted with the IDP domain directly. Test this scenario in Chrome for expected results; Safari/Firefox may show `login_required` errors.

**Verify in DevTools (F12 → Application → Cookies):**
- Inspect cookies on your Auth0 domain (e.g., `your-tenant.us.auth0.com`)
- The session cookie should be present with `SameSite: None; Secure`

### Stop

```bash
docker compose -f docker-compose.auth0.yml down
```

---

## Scenario 5: Auth0 IDP, First-Party Domain, `SameSite=Lax`

**Expected result:** Silent SSO ✅ works — Auth0 session cookies combined with first-party domain relationship enable silent SSO without requiring `SameSite=None`.

> Requires the `*.site.local` entries in your hosts file (same as Scenario 3).

### Prerequisites

**See [AUTH0-SETUP.md](./AUTH0-SETUP.md)** for detailed Auth0 configuration. When setting **Allowed Callback URLs** and **Allowed Origins (CORS)**, use:

Callback URLs:
```
https://app.site.local/callback, https://iframe.site.local/callback
```

CORS Origins:
```
https://app.site.local, https://iframe.site.local
```

### Run

```bash
docker compose -f docker-compose.auth0-first-party-domain.yml up
```

### Test

1. Open **https://app.site.local** in your browser
2. Click **Login** → **Initiate OIDC Login**
3. You are redirected to **Auth0's Universal Login** — log in with your Auth0 account
4. After successful authentication, you are redirected back to `app.site.local` and shown the dashboard
5. Click **Iframe Demo** (or go to `https://app.site.local/iframe-page`)
6. The iframe loads `iframe.site.local` and **silently authenticates** — no Auth0 login prompt appears
7. The iframe displays the authenticated user's details

**Why it works:** Even though Auth0's session cookie defaults to `SameSite=None`, in this scenario we test a key principle: when both the host app and iframe app are on the same first-party domain (`site.local`), cookies work across subdomains regardless of their `SameSite` setting. The browser treats `app.site.local` and `iframe.site.local` as same-site, so even `SameSite=Lax` or `SameSite=Strict` cookies would be sent.

**Verify in DevTools (F12 → Application → Cookies):**
- Inspect cookies on your Auth0 domain
- The session cookie's `SameSite` attribute reflects Auth0's current default

### Stop

```bash
docker compose -f docker-compose.auth0-first-party-domain.yml down
```

---

## Side-by-side comparison

| | Scenario 1 | Scenario 2 | Scenario 3 | Scenario 4 | Scenario 5 |
|---|---|---|---|---|---|
| **Compose file** | `docker-compose.yml` | `docker-compose.samesite-lax.yml` | `docker-compose.first-party-domain.yml` | `docker-compose.auth0.yml` | `docker-compose.auth0-first-party-domain.yml` |
| **Host app** | `app.local` | `app.local` | `app.site.local` | `app.local` | `app.site.local` |
| **Iframe app** | `iframe-app.local` | `iframe-app.local` | `iframe.site.local` | `iframe-app.local` | `iframe.site.local` |
| **IDP** | `idp.local` (self-hosted) | `idp.local` (self-hosted) | `idp.site.local` (self-hosted) | Auth0 (cloud) | Auth0 (cloud) |
| **Cookie `SameSite`** | `None` | `Lax` | `Lax` | `None` (Auth0) | `None` (Auth0) |
| **Same eTLD+1?** | No | No | Yes (`site.local`) | No | Yes (`site.local`) |
| **Silent SSO result** | ✅ Works | ❌ `login_required` | ✅ Works | ✅ Works | ✅ Works |

---

## Troubleshooting

**"Connection refused" or "This site can't be reached"**
- Check containers are running: `docker compose ps`
- Confirm hosts file entries are saved: `cat /etc/hosts | grep local`
- On Windows, flush the DNS cache: `ipconfig /flushdns`

**"State mismatch" error on callback**
- Stale OIDC session state from a previous attempt. Clear all browser cookies for the relevant domains and start again from step 1.

**Silent SSO still works in Scenario 2**
- Confirm you are running the correct compose file: `docker compose -f docker-compose.samesite-lax.yml ps`
- Clear cookies between scenarios — a `SameSite=None` cookie from Scenario 1 can persist and mask the effect.

**First-party scenario: iframe still shows `iframe-app.local`**
- The iframe origin is injected at runtime via `IFRAME_ORIGIN`. Verify it is set correctly:
  ```bash
  docker compose -f docker-compose.first-party-domain.yml config | grep IFRAME_ORIGIN
  ```
- Restart the containers after any config change: `docker compose -f docker-compose.first-party-domain.yml restart domain-a`
