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
