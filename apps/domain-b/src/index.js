require('dotenv').config();
const express = require('express');
const path = require('path');
const morgan = require('morgan');
const bodyParser = require('body-parser');
const fetch = require('node-fetch');
const https = require('https');

const session = require('express-session');
const { initializeClient } = require('./oidc');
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
