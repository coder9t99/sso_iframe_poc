require('dotenv').config();
const express = require('express');
const path = require('path');
const morgan = require('morgan');
const bodyParser = require('body-parser');
const escapeHtml = require('escape-html');
const { generators } = require('openid-client');

const sessionMiddleware = require('./session');
const { initializeClient, getClient } = require('./oidc');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(morgan('combined'));
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());
app.use(sessionMiddleware);

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Helper function to render with layout
function renderWithLayout(res, view, data = {}) {
  const user = res.locals.user || null;
  const layout = require('fs').readFileSync(path.join(__dirname, 'views', 'layout.html'), 'utf-8');
  const viewContent = require('fs').readFileSync(path.join(__dirname, 'views', `${view}.html`), 'utf-8');

  const html = layout
    .replace('<%- title %>', data.title || 'Domain A')
    .replace('<%= body %>', viewContent)
    .replace(/<%- (title|body) %>/g, '')
    .replace('<% if (user) { %>Hello, <%= user.name %><% } %>', user ? `Hello, ${user.name}` : '')
    .replace(/<%\s*if\s*\(user\)\s*\{\s*%>[\s\S]*?<%\s*}\s*else\s*\{\s*%>[\s\S]*?<%\s*}\s*%>/g, (match) => {
      if (user) {
        return `<span style="color: #666;">Hello, ${user.name}</span><a href="/logout">Logout</a>`;
      } else {
        return '<a href="/login">Login</a>';
      }
    });

  res.send(html.replace(/<%=\s*(\w+)\.(\w+)\s*%>/g, (match, obj, prop) => {
    if (obj === 'user' && user) {
      return user[prop] || '';
    }
    return match;
  }));
}

// Middleware to attach user to res.locals
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

// Routes

// Landing page
app.get('/', (req, res) => {
  const layoutContent = require('fs').readFileSync(path.join(__dirname, 'views', 'layout.html'), 'utf-8');
  let landingContent = require('fs').readFileSync(path.join(__dirname, 'views', 'landing.html'), 'utf-8');

  const user = req.session.user || null;
  const currentOrigin = `${req.protocol}://${req.get('host')}`;
  const iframeOrigin = process.env.IFRAME_ORIGIN || 'https://iframe-app.local';
  const oidcIssuer = process.env.OIDC_ISSUER || 'https://idp.local';

  // Substitute template variables in landing content
  landingContent = landingContent
    .replace(/{{currentOrigin}}/g, currentOrigin)
    .replace(/{{iframeOrigin}}/g, iframeOrigin)
    .replace(/{{oidcIssuer}}/g, oidcIssuer);

  let navHtml = user
    ? `<span style="color: #666;">Hello, ${escapeHtml(user.name)}</span><a href="/logout">Logout</a>`
    : '<a href="/login">Login</a>';

  const html = layoutContent
    .replace('<%- title %>', 'Welcome')
    .replace(/<%\s*if\s*\(user\)\s*\{\s*%>[\s\S]*?<%\s*}\s*else\s*\{\s*%>[\s\S]*?<%\s*}\s*%>/g, navHtml)
    .replace('<%= body %>',landingContent);

  res.send(html);
});

// Login page
app.get('/login', (req, res) => {
  const layoutContent = require('fs').readFileSync(path.join(__dirname, 'views', 'layout.html'), 'utf-8');
  const loginContent = require('fs').readFileSync(path.join(__dirname, 'views', 'login.html'), 'utf-8');

  const user = req.session.user || null;

  let navHtml = user
    ? `<span style="color: #666;">Hello, ${escapeHtml(user.name)}</span><a href="/logout">Logout</a>`
    : '<a href="/login">Login</a>';

  const html = layoutContent
    .replace('<%- title %>', 'Login')
    .replace(/<%\s*if\s*\(user\)\s*\{\s*%>[\s\S]*?<%\s*}\s*else\s*\{\s*%>[\s\S]*?<%\s*}\s*%>/g, navHtml)
    .replace('<%= body %>', loginContent);

  res.send(html);
});

// OIDC login initiation
app.get('/auth/login', async (req, res, next) => {
  try {
    const client = getClient();
    const state = generators.state();
    const nonce = generators.nonce();

    req.session.state = state;
    req.session.nonce = nonce;

    const authorizationUrl = client.authorizationUrl({
      scope: 'openid profile email',
      state,
      nonce,
      response_mode: 'form_post'
    });

    res.redirect(authorizationUrl);
  } catch (error) {
    console.error('Login error:', error);
    next(error);
  }
});

// OIDC callback
app.post('/callback', async (req, res, next) => {
  try {
    const client = getClient();
    const params = req.body;

    // Verify state
    if (!req.session.state || req.session.state !== params.state) {
      throw new Error('State mismatch');
    }

    const tokenSet = await client.callback(process.env.OIDC_REDIRECT_URI, params, {
      state: req.session.state,
      nonce: req.session.nonce
    });

    const userinfo = await client.userinfo(tokenSet.access_token);

    req.session.user = {
      sub: userinfo.sub,
      name: userinfo.name,
      email: userinfo.email
    };
    req.session.tokenSet = tokenSet;

    delete req.session.state;
    delete req.session.nonce;

    res.redirect('/dashboard');
  } catch (error) {
    console.error('Callback error:', error);
    next(error);
  }
});

// Dashboard (authenticated)
app.get('/dashboard', (req, res) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }

  const layoutContent = require('fs').readFileSync(path.join(__dirname, 'views', 'layout.html'), 'utf-8');
  const dashboardContent = require('fs').readFileSync(path.join(__dirname, 'views', 'dashboard.html'), 'utf-8');

  const user = req.session.user;
  const escapedUser = {
    sub: escapeHtml(user.sub),
    name: escapeHtml(user.name),
    email: escapeHtml(user.email)
  };

  let navHtml = `<span style="color: #666;">Hello, ${escapedUser.name}</span><a href="/logout">Logout</a>`;

  // Replace user data in dashboard
  let dashContent = dashboardContent
    .replace(/<%=\s*user\.(\w+)\s*%>/g, (match, prop) => escapedUser[prop] || '');

  const html = layoutContent
    .replace('<%- title %>', 'Dashboard')
    .replace(/<%\s*if\s*\(user\)\s*\{\s*%>[\s\S]*?<%\s*}\s*else\s*\{\s*%>[\s\S]*?<%\s*}\s*%>/g, navHtml)
    .replace('<%= body %>',dashContent);

  res.send(html);
});

// Iframe page
app.get('/iframe-page', (req, res) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }

  const layoutContent = require('fs').readFileSync(path.join(__dirname, 'views', 'layout.html'), 'utf-8');
  let iframeContent = require('fs').readFileSync(path.join(__dirname, 'views', 'iframe-page.html'), 'utf-8');

  const user = req.session.user;
  const iframeOrigin = process.env.IFRAME_ORIGIN || 'https://iframe-app.local';

  // Substitute the iframe app origin so the template works across all docker-compose variants
  iframeContent = iframeContent.replace(/https:\/\/iframe-app\.local/g, iframeOrigin);

  let navHtml = `<span style="color: #666;">Hello, ${escapeHtml(user.name)}</span><a href="/logout">Logout</a>`;

  const html = layoutContent
    .replace('<%- title %>', 'Iframe Demo')
    .replace(/<%\s*if\s*\(user\)\s*\{\s*%>[\s\S]*?<%\s*}\s*else\s*\{\s*%>[\s\S]*?<%\s*}\s*%>/g, navHtml)
    .replace('<%= body %>', iframeContent);

  res.send(html);
});

// Logout
app.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout error:', err);
    }
    res.redirect('/');
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// Initialize and start server
async function start() {
  try {
    console.log('Initializing OIDC client...');
    await initializeClient();
    console.log('OIDC client initialized');

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Domain A app running at https://app.local:${PORT}`);
      console.log(`OIDC Issuer: ${process.env.OIDC_ISSUER}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();
