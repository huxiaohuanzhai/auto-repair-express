/**
 * Simulated authentication middleware
 * Uses a simple token-based auth for testing purposes.
 * Valid tokens: "valid-token-user" (role: user), "valid-token-admin" (role: admin)
 */

const VALID_TOKENS = {
  'valid-token-user': { userId: 1, role: 'user' },
  'valid-token-admin': { userId: 2, role: 'admin' },
};

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({ error: 'Authorization header is required' });
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return res.status(401).json({ error: 'Invalid authorization format. Use: Bearer <token>' });
  }

  const token = parts[1];
  const tokenData = VALID_TOKENS[token];

  if (!tokenData) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  req.user = tokenData;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

module.exports = { authenticate, requireAdmin, VALID_TOKENS };
