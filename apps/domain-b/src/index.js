require('dotenv').config();
const express = require('express');
const path = require('path');
const morgan = require('morgan');
const bodyParser = require('body-parser');
const https = require('https');

const session = require('express-session');
const { Issuer, generators } = require('openid-client');
const { initializeClient, getClient } = require('./oidc');

const app = express();
const port = process.env.PORT || 3002;

// HTTPS agent for dev (self-signed certs)
const httpsAgent = new https.Agent({
  rejectUnauthorized: false
});

// Trust Caddy reverse proxy so req.secure is correct (needed for Secure cookies)
app.set('trust proxy', 1);

// Middleware
app.use(morgan('combined'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-secret',
  resave: false,
  saveUninitialized: true,
  cookie: {
    secure: true,      // Served via HTTPS (Caddy) — required for SameSite=None
    httpOnly: true,
    sameSite: 'none',  // Must be None so cookie is sent in cross-site iframe context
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

// Renders a self-contained HTML result page for the iframe
function renderSSOResult(success, error, user) {
  const userJson = user ? JSON.stringify(user, null, 2) : null;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; }
    h2 { margin-bottom: 15px; color: #333; }
    .status { padding: 15px; border-radius: 4px; margin: 10px 0; }
    .success { background: #d4edda; color: #155724; }
    .error { background: #f8d7da; color: #721c24; }
    pre { background: #f5f5f5; padding: 10px; border-radius: 4px; font-size: 12px; margin-top: 10px; white-space: pre-wrap; }
  </style>
</head>
<body>
  <h2>Silent SSO Check</h2>
  ${success
    ? `<div class="status success">Silent SSO Successful! IDP session recognised.</div>
       <pre>User Info:\n${userJson}</pre>`
    : `<div class="status error">Silent SSO Failed: ${error}</div>`
  }
  <script>
    window.parent.postMessage(
      ${success
        ? `{ type: 'sso_success', user: ${userJson} }`
        : `{ type: 'sso_error', error: '${error}' }`
      },
      '${process.env.PARENT_ORIGIN || 'https://app.local'}'
    );
  </script>
</body>
</html>`;
}

// Routes

// Iframe entry — initiates silent OIDC auth with prompt=none
app.get('/iframe-check-auth', async (req, res) => {
  try {
    const client = getClient();
    const state = generators.state();
    const nonce = generators.nonce();

    req.session.iframeState = state;
    req.session.iframeNonce = nonce;

    const authUrl = client.authorizationUrl({
      scope: 'openid profile email',
      state,
      nonce,
      prompt: 'none',
      response_mode: 'query'
    });

    res.redirect(authUrl);
  } catch (err) {
    console.error('iframe-check-auth error:', err);
    res.send(renderSSOResult(false, 'Failed to initiate silent auth: ' + err.message));
  }
});

// OIDC callback — handles code exchange after silent auth
app.get('/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;

  if (error) {
    console.log('Silent auth failed:', error, error_description);
    return res.send(renderSSOResult(false, error + (error_description ? ': ' + error_description : '')));
  }

  if (!req.session.iframeState || req.session.iframeState !== state) {
    return res.send(renderSSOResult(false, 'state_mismatch'));
  }

  try {
    const client = getClient();
    const tokenSet = await client.callback(
      process.env.OIDC_REDIRECT_URI,
      req.query,  // pass all params (code, state, iss, etc.)
      { state: req.session.iframeState, nonce: req.session.iframeNonce }
    );

    const userinfo = await client.userinfo(tokenSet.access_token);

    delete req.session.iframeState;
    delete req.session.iframeNonce;

    return res.send(renderSSOResult(true, null, {
      sub: userinfo.sub,
      name: userinfo.name,
      email: userinfo.email
    }));
  } catch (err) {
    console.error('Callback error:', err);
    return res.send(renderSSOResult(false, err.message));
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
  app.listen(port, '0.0.0.0', () => {
    console.log(`Domain B (iframe-app.local) listening on port ${port}`);
  });
}).catch(error => {
  console.error('Startup failed:', error);
  process.exit(1);
});
