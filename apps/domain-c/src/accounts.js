// Mock user accounts for development
const accounts = {
  'user@example.com': {
    userId: 'user@example.com',
    email: 'user@example.com',
    name: 'Test User',
    password: 'password'
  }
};

module.exports = {
  findByUsername: (username) => accounts[username],
  findById: (userId) => {
    for (const [email, account] of Object.entries(accounts)) {
      if (account.userId === userId) {
        return account;
      }
    }
    return undefined;
  },
  authenticate: (username, password) => {
    const account = accounts[username];
    if (!account) {
      return null;
    }
    if (account.password !== password) {
      return null;
    }
    return account;
  }
};
