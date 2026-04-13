import 'dotenv/config.js';
import express from 'express';
import Provider from 'oidc-provider';
import path from 'path';
import morgan from 'morgan';
import bodyParser from 'body-parser';
import cookieParser from 'cookie-parser';
import { fileURLToPath } from 'url';
import { readFile } from 'fs/promises';

import { issuer, configuration } from './config.js';
import * as accounts from './accounts.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3003;

// Middleware
app.use(morgan('combined'));
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: true }));
app.set('view engine', 'html');
app.set('views', path.join(__dirname, 'views'));
app.engine('html', async (filepath, data, callback) => {
  try {
    let content = await readFile(filepath, 'utf8');
    // Simple template variable substitution for {{ variableName }}
    if (data) {
      content = content.replace(/\{\{(\w+)\}\}/g, (match, varName) => {
        return data[varName] !== undefined ? data[varName] : match;
      });
    }
    callback(null, content);
  } catch (err) {
    callback(err);
  }
});

// Set findAccount callback BEFORE initializing Provider
configuration.findAccount = (ctx, id) => {
  const account = accounts.findById(id);
  if (!account) {
    return undefined;
  }
  // Return account object with claims method
  return {
    accountId: id,
    claims: (use, scope) => {
      return {
        sub: account.userId,
        name: account.name,
        email: account.email,
        email_verified: true
      };
    }
  };
};

// Initialize OIDC Provider
const oidc = new Provider(issuer, configuration);

// Trust the reverse proxy (Caddy) — needed for correct https:// endpoint URLs
oidc.proxy = true;

// Disable dev interactions to use our custom login form
oidc.disableDevInteractions = true;

// Hook: restore OIDC session from _accountId cookie before any authorization check
oidc.on('authorization.accepted', async (ctx) => {
  console.log('[AuthHook] Authorization accepted for:', ctx.oidc.client.clientId);
});

// Log all errors for debugging
oidc.on('server_error', (ctx, err) => {
  console.error('OIDC server_error:', err.message, err.stack);
});

// Login page — handles both interaction-based and custom session flows
app.get('/login', (req, res) => {
  const { interaction } = req.query;
  res.render('login', { interaction });
});

// Handle login form submission
app.post('/login', async (req, res) => {
  try {
    const { login_hint, password, return_to, interaction } = req.body;
    const username = login_hint;

    console.log('[POST /login] Processing login for user:', username, 'interaction:', interaction);

    if (!username || !password) {
      console.log('[POST /login] Missing credentials');
      return res.status(400).render('login', { interaction });
    }

    const account = accounts.authenticate(username, password);
    if (!account) {
      console.log('[POST /login] Authentication failed for:', username);
      return res.status(401).render('login', { interaction });
    }

    console.log('[POST /login] Authentication successful for:', username);

    // Set IDP session cookie — SameSite=None allows cross-site iframe access
    // This enables silent SSO across different domains
    res.cookie('_accountId', account.userId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',  // Critical for cross-domain iframe SSO
      maxAge: 30 * 24 * 60 * 60 * 1000,  // 30 days
      path: '/'
    });

    console.log('[POST /login] Set _accountId cookie for:', account.userId);

    // If this is an OIDC interaction, complete both login and consent in one step
    if (interaction) {
      console.log('[POST /login] Completing interaction:', interaction);
      try {
        // Retrieve the interaction details to build the consent grant
        const interactionDetails = await oidc.interactionDetails(req, res);
        const { prompt: { name }, params, session } = interactionDetails;
        console.log('[POST /login] Interaction prompt:', name);

        // Build the consent grant for all requested scopes and claims
        let grant;
        if (session && session.accountId === account.userId) {
          // Reuse existing grant if available
          grant = await oidc.Grant.find(interactionDetails.grantId);
        }
        if (!grant) {
          grant = new oidc.Grant({
            accountId: account.userId,
            clientId: params.client_id,
          });
        }

        // Grant all requested scopes and claims
        if (params.scope) {
          grant.addOIDCScope(params.scope);
        }
        grant.addOIDCClaims(['sub', 'name', 'email', 'email_verified']);
        const grantId = await grant.save();

        const result = await oidc.interactionFinished(req, res, {
          login: { accountId: account.userId },
          consent: { grantId }
        }, { mergeWithLastSubmission: false });
        console.log('[POST /login] Interaction completed, result:', result);
        return;
      } catch (err) {
        console.error('[POST /login] Error completing interaction:', err.message, err.stack);
        return res.status(500).send('Interaction completion failed');
      }
    }

    // Otherwise redirect back to the original authorization request (custom session flow)
    let returnTo = return_to ? decodeURIComponent(return_to) : '/';
    console.log('[POST /login] Redirecting to:', returnTo);
    res.redirect(302, returnTo);
  } catch (err) {
    console.error('[POST /login] Error:', err.message);
    res.status(500).send('Login failed');
  }
});

const corsOrigin = process.env.CORS_ORIGIN || 'https://iframe-app.local';

// Session check endpoint — called cross-origin from the iframe app
// Browser sends _accountId cookie (SameSite=None) to prove IDP session exists
app.options('/session/check', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.sendStatus(204);
});

app.get('/session/check', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');

  const accountId = req.cookies._accountId;
  if (!accountId) {
    return res.json({ success: false, error: 'No IDP session' });
  }

  const account = accounts.findById(accountId);
  if (!account) {
    return res.json({ success: false, error: 'Account not found' });
  }

  res.json({
    success: true,
    user: {
      sub: account.userId,
      name: account.name,
      email: account.email
    }
  });
});

// Session verification middleware: check for authenticated user
// This allows oidc-provider to recognize pre-authenticated sessions
app.use((req, res, next) => {
  const accountId = req.cookies._accountId;

  if (accountId) {
    const account = accounts.findById(accountId);
    if (account) {
      console.log('[Session] User has valid session:', accountId);
      // Store on request for access in route handlers
      req.authenticatedAccountId = accountId;
    }
  }

  next();
});

// Handle interaction endpoint with custom login form
// This must come BEFORE oidc.callback() so it takes precedence
app.get('/interaction/:uid', (req, res) => {
  const { uid } = req.params;
  console.log('[Interaction] Showing login form for interaction:', uid);
  res.render('login', { interaction: uid });
});

// Mount OIDC provider middleware
app.use(oidc.callback());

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

// Start server - listen on all interfaces for Docker network access
const server = app.listen(port, '0.0.0.0', () => {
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
