const { Issuer } = require('openid-client');
const https = require('https');

let client = null;

async function initializeClient(maxRetries = 30) {
  // For development: accept self-signed certificates
  const httpsAgent = new https.Agent({ rejectUnauthorized: false });

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const issuer = await Issuer.discover(process.env.OIDC_ISSUER, { agent: httpsAgent });
      client = new issuer.Client({
        client_id: process.env.OIDC_CLIENT_ID,
        client_secret: process.env.OIDC_CLIENT_SECRET,
        redirect_uris: [process.env.OIDC_REDIRECT_URI],
        response_types: ['code']
      });
      return client;
    } catch (err) {
      if (attempt < maxRetries) {
        const delay = Math.min(1000 * attempt, 5000); // Exponential backoff, max 5s
        console.log(`OIDC discovery failed (attempt ${attempt}/${maxRetries}), retrying in ${delay}ms...`, err.message);
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        throw err;
      }
    }
  }
}

function getClient() {
  if (!client) {
    throw new Error('OIDC client not initialized. Call initializeClient first.');
  }
  return client;
}

module.exports = {
  initializeClient,
  getClient
};
