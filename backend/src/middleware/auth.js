// backend/src/middleware/auth.js
const { getAuth } = require('@clerk/express');

const auth = async (req, res, next) => {
    const { isAuthenticated, userId } = getAuth(req);

    if (!isAuthenticated) {
        return res.status(401).json({ error: 'No token provided' });
    }

    // Clerk's user ID starts with user_, stored in the sub claim
    req.userId = userId;
    req.user = { userId };
    next();
};

module.exports = auth;