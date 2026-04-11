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

  // Input validation
  if (!login_hint || !password) {
    return res.status(400).render('login');
  }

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
