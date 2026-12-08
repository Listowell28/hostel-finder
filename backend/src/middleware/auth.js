const { clerkClient } = require('@clerk/express');
const pool = require('../config/database');

const auth = async (req, res, next) => {
  try {
    const { userId } = req.auth; // This gets the Clerk ID (user_3Myx...)

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // ✅ Look up the Integer ID in your database using the Clerk ID
    let result = await pool.query('SELECT id FROM users WHERE clerk_user_id = $1', [userId]);

    // (Optional) If the user doesn't exist in the DB yet, create them...
    
    // ✅ SET req.userId TO THE INTEGER ID, NOT THE STRING
    req.userId = result.rows[0].id; 
    
    next();
  } catch (err) {
    console.error('Auth Middleware Error:', err);
    res.status(401).json({ error: 'Unauthorized' });
  }
};

module.exports = auth;