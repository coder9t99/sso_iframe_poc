# Auth0 Setup Guide

This guide walks you through configuring Auth0 for the `docker-compose.auth0.yml` scenario.

## Step 1: Create an Auth0 Account

1. Go to [auth0.com](https://auth0.com)
2. Click **Sign Up** and create a free account
3. Choose a tenant domain name (e.g., `your-tenant`) — Auth0 will assign a region (`us.auth0.com`, `eu.auth0.com`, etc.)
4. Your Auth0 domain will be something like: `your-tenant.us.auth0.com`

## Step 2: Create a Regular Web Application

1. After signup, go to [Auth0 Dashboard](https://manage.auth0.com/dashboard)
2. Navigate to **Applications** → **Applications** (left sidebar)
3. Click **+ Create Application** (top right)
4. In the dialog:
   - **Name:** Enter `Silent SSO POC` (or any name)
   - **Choose an application type:** Select **Regular Web Applications**
5. Click **Create**

## Step 3: Configure Application Settings

Your new application is now created. You'll see a page with application details.

### 3a. Note Your Credentials

On the **Settings** tab, find and copy these values (you'll need them for `docker-compose.auth0.yml`):

- **Domain** — at the top of the page, shows your Auth0 domain (e.g., `your-tenant.us.auth0.com`)
- **Client ID** — under "Basic Information"
- **Client Secret** — under "Basic Information" (you may need to scroll or click "Show")

### 3b. Set Allowed Callback URLs

Still on the **Settings** tab, find the **Allowed Callback URLs** field and enter:

```
https://app.local/callback, https://iframe-app.local/callback
```

(Use commas to separate multiple URLs. Make sure there are no extra spaces.)

### 3c. Set Allowed Origins (CORS)

Find the **Allowed Origins (CORS)** field and enter:

```
https://app.local, https://iframe-app.local
```

### 3d. Save Settings

Scroll to the bottom and click **Save Changes**.

## Step 4: Update docker-compose.auth0.yml

Open `docker-compose.auth0.yml` in the repository and replace the placeholder values:

```yaml
environment:
  - OIDC_ISSUER=https://<YOUR_AUTH0_DOMAIN>/
  - OIDC_CLIENT_ID=<YOUR_AUTH0_CLIENT_ID>
  - OIDC_CLIENT_SECRET=<YOUR_AUTH0_CLIENT_SECRET>
```

**Example:**

If your credentials are:
- Domain: `my-tenant.us.auth0.com`
- Client ID: `abc123xyz`
- Client Secret: `super_secret_key_here`

Then update to:

```yaml
environment:
  - OIDC_ISSUER=https://my-tenant.us.auth0.com/
  - OIDC_CLIENT_ID=abc123xyz
  - OIDC_CLIENT_SECRET=super_secret_key_here
```

**Do this for both `domain-a` and `domain-b` services** (or use the same credentials for both — they're the same application).

## Step 5: Update Your Hosts File

Ensure these entries are in your system's hosts file:

**macOS / Linux:**
```bash
sudo nano /etc/hosts
```

**Windows (as Administrator):**
```
notepad C:\Windows\System32\drivers\etc\hosts
```

Add:
```
127.0.0.1  app.local
127.0.0.1  iframe-app.local
```

Save and close.

## Step 6: Run the Scenario

```bash
docker compose -f docker-compose.auth0.yml up
```

Wait for containers to start (you'll see logs from domain-a and domain-b).

## Step 7: Test

1. Open **https://app.local** in your browser
2. Click **Login** → **Initiate OIDC Login**
3. You'll be redirected to **Auth0's Universal Login** page
4. Log in with your Auth0 account (the email/password you used to sign up, or a test user if you created one)
5. You'll be redirected back to `app.local` showing the dashboard with your user info
6. Click **Iframe Demo** (or navigate to `https://app.local/iframe-page`)
7. The iframe loads `iframe-app.local` and **silently authenticates** — no login prompt appears
8. The iframe displays your authenticated user details

⚠️ **Browser Compatibility:** Silent SSO works in **Chrome/Edge** but may fail in **Safari** and **Firefox** due to their stricter tracking prevention policies (ITP and ETP). For full cross-browser support, you may need to implement user-initiated re-authentication or use alternative approaches like top-level redirects with `prompt=none`.

## Why This Works

- Auth0 sets session cookies with `SameSite=None; Secure` by default to support cross-origin use
- When the iframe redirects to Auth0 with `prompt=none` (silent auth), the browser sends the Auth0 session cookie even though the request crosses domain boundaries
- Auth0 recognizes the session and issues tokens without showing a login prompt

## Troubleshooting

**"Invalid redirect URI" error**
- Make sure the callback URLs in Auth0 **exactly match** what's in your docker-compose file
- Check for trailing slashes and https vs http
- Re-save the application settings after making changes

**"Connection refused" or "This site can't be reached"**
- Verify containers are running: `docker compose -f docker-compose.auth0.yml ps`
- Check hosts file entries: `cat /etc/hosts | grep local` (macOS/Linux) or `type C:\Windows\System32\drivers\etc\hosts | findstr local` (Windows)
- Flush DNS cache on Windows: `ipconfig /flushdns`

**Silent SSO doesn't work (iframe shows login prompt)**
- Clear all browser cookies for `app.local`, `iframe-app.local`, and Auth0 domain
- Log in again to `app.local` to create a fresh Auth0 session
- Then test the iframe demo
- If it still fails, check browser console for errors in the Network tab (DevTools F12)

**Auth0 Domain Not Found**
- Make sure you're using the full Auth0 domain (e.g., `my-tenant.us.auth0.com`), not just the tenant name
- The `OIDC_ISSUER` URL must end with `/` (e.g., `https://my-tenant.us.auth0.com/`)

## Stop the Scenario

```bash
docker compose -f docker-compose.auth0.yml down
```

---

That's it! You now have a working cross-domain silent SSO setup with Auth0.
