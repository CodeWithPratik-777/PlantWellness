const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : null;

    // Authorization header is useful when the frontend and API live on
    // different domains. Cookie auth remains the default for same-origin use.
    const token = req.cookies.token || bearerToken || req.query.token;

    if (!token) {
      return res.status(401).json({ message: 'Unauthorized access: No token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');

    if (!user) {
      return res.status(401).json({ message: 'Unauthorized access: User not found' });
    }

    if (user.isBanned) {
      return res.status(403).json({ message: 'Access denied: Your account has been banned' });
    }

    req.user = user;
    req.authToken = token;
    next();
  } catch (error) {
    console.error('JWT Error:', error.message);
    return res.status(401).json({ message: 'Unauthorized access: Invalid or expired token' });
  }
};

module.exports = { protect };
