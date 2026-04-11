// Mock user accounts for development
const accounts = {
  'user@example.com': {
    userId: 'user@example.com',
    email: 'user@example.com',
    name: 'Test User',
    password: 'password'
  }
};

const findByUsername = (username) => accounts[username];

const findById = (userId) => {
  for (const [email, account] of Object.entries(accounts)) {
    if (account.userId === userId) {
      return account;
    }
  }
  return undefined;
};

const authenticate = (username, password) => {
  const account = accounts[username];
  if (!account) {
    return null;
  }
  if (account.password !== password) {
    return null;
  }
  return account;
};

export { findByUsername, findById, authenticate };
