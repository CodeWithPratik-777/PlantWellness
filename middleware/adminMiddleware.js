/**
 * Must be used after protect().
 * Keeps administrative endpoints inaccessible to ordinary authenticated users.
 */
const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Administrator access required.'
    });
  }
  next();
};

module.exports = { adminOnly };
