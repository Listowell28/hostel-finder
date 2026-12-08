const { clerkClient, getAuth } = require('@clerk/express');
const pool = require('../config/database');

const auth = async (req, res, next) => {
  try {
    // ✅ Use getAuth(req) instead of req.auth to safely read the Clerk token
    const authData = getAuth(req);
    const userId = authData?.userId;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: No token provided' });
    }

    // Look up the Integer ID in your database using the Clerk ID
    let result = await pool.query('SELECT id FROM users WHERE clerk_user_id = $1', [userId]);

    // ✅ If the user isn't in the database yet (e.g., they just signed up via Clerk), create them!
    if (result.rows.length === 0) {
      console.log('User not found in DB, fetching from Clerk...');
      const clerkUser = await clerkClient.users.getUser(userId);
      const email = clerkUser.emailAddresses?.[0]?.emailAddress || '';
      const fullName = `${clerkUser.firstName || ''} ${clerkUser.lastName || ''}`.trim() || email || 'User';
      
      const insert = await pool.query(
        `INSERT INTO users (clerk_user_id, email, full_name, role)
         VALUES ($1, $2, $3, 'student')
         RETURNING id`,
        [userId, email || `${userId}@clerk.local`, fullName]
      );
      result = insert;
    }

    // ✅ SET req.userId TO THE INTEGER ID
    req.userId = result.rows[0].id; 
    
    next();
  } catch (err) {
    console.error('Auth Middleware Error:', err.message);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

module.exports = auth;