const issuer = process.env.ISSUER || 'http://domain-c:3003';

// COOKIE_SAMESITE controls whether the IDP session cookie is sent cross-site.
// 'none'  — sent in cross-site iframe navigations → silent SSO works across different domains
// 'lax'   — NOT sent in cross-site iframes → silent SSO fails unless all parties share a first-party domain
const cookieSameSite = process.env.COOKIE_SAMESITE || 'none';

const clientARedirectUri = process.env.CLIENT_A_REDIRECT_URI || 'https://app.local/callback';
const clientBRedirectUri = process.env.CLIENT_B_REDIRECT_URI || 'https://iframe-app.local/callback';

// OIDC Provider configuration
const configuration = {
  clients: [
    {
      client_id: 'domain-a-client',
      client_secret: 'domain-a-secret',
      redirect_uris: [clientARedirectUri],
      response_types: ['code'],
      grant_types: ['authorization_code'],
      token_endpoint_auth_method: 'client_secret_basic'
    },
    {
      client_id: 'domain-b-client',
      client_secret: 'domain-b-secret',
      redirect_uris: [clientBRedirectUri],
      response_types: ['code'],
      grant_types: ['authorization_code'],
      token_endpoint_auth_method: 'client_secret_basic'
    }
  ],
  // Custom interactions URL — points to our custom login form
  interactions: {
    url: (ctx, interaction) => `/login?interaction=${interaction.uid}`
  },
  // Session cookie configuration — KEY FOR SILENT SSO
  // cookieSameSite is driven by COOKIE_SAMESITE env var to allow testing different scenarios
  cookies: {
    keys: ['dev-cookie-secret-change-in-production'],
    short: {
      secure: true,
      httpOnly: true,
      sameSite: cookieSameSite,
      path: '/',
      maxAge: 1800 // 30 minutes
    },
    long: {
      secure: true,
      httpOnly: true,
      sameSite: cookieSameSite,
      path: '/',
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
  // PKCE not required for dev — v8 requires a function
  pkce: {
    required: () => false
  },

  // Auto-grant consent for all registered clients so silent SSO (prompt=none) works
  // without requiring a separate consent interaction per client.
  // In a production setup, you'd only auto-grant for trusted first-party clients.
  async loadExistingGrant(ctx) {
    const grantId = ctx.oidc.result?.consent?.grantId
      ?? ctx.oidc.session?.grantIdFor(ctx.oidc.client.clientId);

    if (grantId) {
      const grant = await ctx.oidc.provider.Grant.find(grantId);
      if (grant) return grant;
    }

    // Auto-create grant for any registered client — enables silent SSO cross-domain
    const grant = new ctx.oidc.provider.Grant({
      accountId: ctx.oidc.session.accountId,
      clientId: ctx.oidc.client.clientId,
    });
    grant.addOIDCScope(ctx.oidc.params.scope || 'openid profile email');
    grant.addOIDCClaims(['sub', 'name', 'email', 'email_verified']);
    await grant.save();
    return grant;
  },
};

export { issuer, configuration };
