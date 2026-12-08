const express = require('express');
const cors = require('cors');
const pool = require('./src/config/database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const session = require('express-session');
const passport = require('./auth');
const http = require('http');
const socketIo = require('socket.io');
require('dotenv').config();
const path = require('path');
const multer = require('multer');
const fs = require('fs');
const sgMail = require('@sendgrid/mail');

// ============ CLERK IMPORTS ============
const { clerkMiddleware, getAuth, clerkClient } = require('@clerk/express');

// Add this right after: const app = express();
const loginAttempts = {}; 
const MAX_ATTEMPTS = 3;
const LOCK_TIME = 15 * 60 * 1000; // 15 minutes lockout

// SMS Imports
const { 
  sendAdminBookingNotification,
  sendUserBookingConfirmation,
  sendUserBookingCancellation
} = require('./mnotify');

const app = express();
const PORT = process.env.PORT || 5000;

// Initialize SendGrid
if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

// Create HTTP server and Socket.io
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: 'https://hostel-finder-xi.vercel.app',
    credentials: true
  }
});

// ============ MIDDLEWARE ============
app.use(cors({
  origin: [
    'http://localhost:5173',
    'https://hostel-finder-xi.vercel.app',
    'https://hostel-finder-backend-sxh0.onrender.com'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

// ============ CLERK MIDDLEWARE ============
// MUST be after express.json() and before any route that uses getAuth()
app.use(clerkMiddleware());

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const bookingRoutes = require('./src/routes/bookingRoutes');
app.use('/api/bookings', bookingRoutes);

const reviewRoutes = require('./src/routes/reviewRoutes');
app.use('/api/reviews', reviewRoutes);

app.use(session({
  secret: process.env.SESSION_SECRET || 'session_secret_key',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false }
}));

app.use(passport.initialize());
app.use(passport.session());

const JWT_SECRET = process.env.JWT_SECRET || 'hostel_finder_super_secret_key_2026';

// ============ AD UPLOAD CONFIG ============
const adUploadDir = path.join(__dirname, 'uploads', 'ads');
if (!fs.existsSync(adUploadDir)) {
  fs.mkdirSync(adUploadDir, { recursive: true });
}

const adStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, adUploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const adFileFilter = (req, file, cb) => {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only images and MP4 videos allowed.'), false);
  }
};

const adUpload = multer({
  storage: adStorage,
  fileFilter: adFileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }
});

// ============ TOKEN GENERATION (kept for backward compatibility) ============
const generateToken = (user) => {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

// ============ AUTH FUNCTIONS (kept for legacy register/login) ============
async function registerUser(email, password, full_name, phone, role = 'student') {
  const existingUser = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  if (existingUser.rows.length > 0) {
    throw new Error('User already exists');
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const result = await pool.query(
    `INSERT INTO users (email, password_hash, full_name, phone, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, email, full_name, phone, role, created_at`,
    [email, hashedPassword, full_name, phone, role]
  );

  return result.rows[0];
}

async function loginUser(email, password) {
  const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  if (result.rows.length === 0) {
    throw new Error('Invalid credentials');
  }

  const user = result.rows[0];
  const validPassword = await bcrypt.compare(password, user.password_hash);
  if (!validPassword) {
    throw new Error('Invalid credentials');
  }

  const token = jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role
    }
  };
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return null;
  }
}

// ============ CLERK-POWERED AUTHENTICATE ============
async function authenticate(req, res, next) {
  try {
    const { isAuthenticated, userId } = getAuth(req);

    if (!isAuthenticated || !userId) {
      return res.status(401).json({ error: 'No token provided' });
    }

    // Look up user in our DB by Clerk ID
    let result = await pool.query(
      'SELECT id, email, full_name, phone, role FROM users WHERE clerk_user_id = $1',
      [userId]
    );

    // Auto-create DB user on first sign-in
    if (result.rows.length === 0) {
      let email = '';
      let fullName = '';
      let phone = '';

      try {
        const clerkUser = await clerkClient.users.getUser(userId);
        email = clerkUser.emailAddresses?.[0]?.emailAddress || '';
        fullName = `${clerkUser.firstName || ''} ${clerkUser.lastName || ''}`.trim() || email || 'User';
        phone = clerkUser.phoneNumbers?.[0]?.phoneNumber || '';
      } catch (clerkErr) {
        console.error('Failed to fetch Clerk user:', clerkErr.message);
      }

      // Try to link to an existing user by email (e.g. migrated users)
      if (email) {
        const existingByEmail = await pool.query(
          'SELECT id, email, full_name, phone, role FROM users WHERE email = $1',
          [email]
        );

        if (existingByEmail.rows.length > 0) {
          await pool.query(
            'UPDATE users SET clerk_user_id = $1 WHERE id = $2',
            [userId, existingByEmail.rows[0].id]
          );
          result = existingByEmail;
        }
      }

      // If still not found, create fresh record
      if (result.rows.length === 0) {
        const insert = await pool.query(
          `INSERT INTO users (clerk_user_id, email, full_name, phone, role)
           VALUES ($1, $2, $3, $4, 'student')
           RETURNING id, email, full_name, phone, role`,
          [userId, email || `${userId}@clerk.local`, fullName, phone]
        );
        result = insert;
      }
    }

    req.user = result.rows[0];
    req.userId = result.rows[0].id;
    next();
  } catch (err) {
    console.error('Auth error:', err.message);
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// ============ FORGOT PASSWORD ============
const otpStore = {};

const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

const sendOTPEmail = async (email, otp, full_name) => {
  try {
    const fromEmail = process.env.EMAIL_FROM || 'noreply@hostelfinder.com';
    
    const msg = {
      to: email,
      from: fromEmail,
      subject: 'HostelFinder - Password Reset OTP',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #1a1a2e; color: white; border-radius: 10px;">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #e94560; margin: 0;">HostelFinder</h1>
            <p style="color: #8892b0; margin: 5px 0;">Find Your Perfect Space</p>
          </div>
          
          <div style="background: rgba(255,255,255,0.05); padding: 20px; border-radius: 10px;">
            <h2 style="color: #e94560; text-align: center;">Password Reset</h2>
            <p>Hello ${full_name || 'User'},</p>
            <p>We received a request to reset your password for your HostelFinder account.</p>
            
            <div style="text-align: center; margin: 30px 0;">
              <div style="display: inline-block; background: #e94560; color: white; padding: 15px 40px; border-radius: 8px; font-size: 32px; font-weight: bold; letter-spacing: 8px;">
                ${otp}
              </div>
              <p style="color: #8892b0; font-size: 12px; margin-top: 10px;">This code expires in 10 minutes</p>
            </div>
            
            <p style="color: #8892b0; font-size: 14px;">If you didn't request this, please ignore this email.</p>
            
            <hr style="border-color: rgba(255,255,255,0.1); margin: 20px 0;" />
            
            <p style="color: #8892b0; font-size: 12px; text-align: center;">
              HostelFinder - Find Your Perfect Space<br />
              <a href="https://hostel-finder-xi.vercel.app" style="color: #e94560; text-decoration: none;">Visit our website</a>
            </p>
          </div>
        </div>
      `
    };

    await sgMail.send(msg);
    console.log('Email OTP sent to:', email);
    return true;
  } catch (err) {
    console.error('Email error:', err.response?.body || err.message);
    return false;
  }
};

// ============ API ROUTES ============

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Backend is running!',
    timestamp: new Date().toISOString()
  });
});

// ============ FORGOT PASSWORD ROUTES ============

// Step 1: Request OTP
app.post('/api/auth/forgot-password', async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  try {
    const userResult = await pool.query(
      'SELECT id, email, full_name, phone FROM users WHERE email = $1',
      [email]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'No account found with this email' });
    }

    const user = userResult.rows[0];
    const otp = generateOTP();
    const expiresAt = Date.now() + 10 * 60 * 1000;

    otpStore[email] = {
      otp,
      expiresAt,
      userId: user.id,
      attempts: 0
    };

    const emailSent = await sendOTPEmail(email, otp, user.full_name);

    if (!emailSent) {
      return res.status(500).json({ error: 'Failed to send OTP email' });
    }

    res.json({
      success: true,
      message: 'OTP sent to your email',
      verificationId: email
    });

  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Failed to process request' });
  }
});

// Step 2: Verify OTP
app.post('/api/auth/verify-otp', async (req, res) => {
  const { email, code, verificationId } = req.body;

  if (!email || !code) {
    return res.status(400).json({ error: 'Email and code are required' });
  }

  try {
    const stored = otpStore[email];
    if (!stored) {
      return res.status(400).json({ error: 'No OTP request found' });
    }

    if (Date.now() > stored.expiresAt) {
      delete otpStore[email];
      return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    }

    if (stored.attempts >= 5) {
      delete otpStore[email];
      return res.status(400).json({ error: 'Too many failed attempts. Please request a new OTP.' });
    }

    if (stored.otp !== code) {
      stored.attempts += 1;
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    stored.verified = true;
    res.json({ 
      success: true, 
      message: 'OTP verified successfully' 
    });

  } catch (err) {
    console.error('Verify OTP error:', err);
    res.status(500).json({ error: 'Failed to verify OTP' });
  }
});

// Step 3: Reset Password
app.post('/api/auth/reset-password', async (req, res) => {
  const { email, code, newPassword } = req.body;

  if (!email || !code || !newPassword) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    const stored = otpStore[email];
    if (!stored || !stored.verified) {
      return res.status(400).json({ error: 'OTP not verified' });
    }

    if (stored.otp !== code) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await pool.query(
      'UPDATE users SET password_hash = $1 WHERE email = $2',
      [hashedPassword, email]
    );

    delete otpStore[email];

    res.json({
      success: true,
      message: 'Password reset successfully'
    });

  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// Resend OTP
app.post('/api/auth/resend-otp', async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  try {
    const userResult = await pool.query(
      'SELECT full_name FROM users WHERE email = $1',
      [email]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'No account found' });
    }

    const otp = generateOTP();
    const expiresAt = Date.now() + 10 * 60 * 1000;

    otpStore[email] = {
      otp,
      expiresAt,
      userId: userResult.rows[0].id,
      attempts: 0
    };

    const emailSent = await sendOTPEmail(email, otp, userResult.rows[0].full_name);

    if (!emailSent) {
      return res.status(500).json({ error: 'Failed to send OTP email' });
    }

    res.json({ 
      success: true, 
      message: 'New OTP sent to your email' 
    });

  } catch (err) {
    console.error('Resend OTP error:', err);
    res.status(500).json({ error: 'Failed to resend OTP' });
  }
});

// Google Callback (legacy passport – kept, but unused by frontend now)
app.get('/api/auth/google/callback',
  passport.authenticate('google', { 
    failureRedirect: '/login',
    session: false
  }),
  (req, res) => {
    try {
      const user = req.user;
      const token = generateToken(user);
      const frontendURL = process.env.FRONTEND_URL || 'http://localhost:5173';
      res.redirect(`${frontendURL}/social-callback?token=${token}&user=${encodeURIComponent(JSON.stringify(user))}`);
    } catch (err) {
      console.error('Google callback error:', err);
      res.redirect('/login');
    }
  }
);

// GitHub Callback
app.get('/api/auth/github/callback',
  passport.authenticate('github', { 
    failureRedirect: '/login',
    session: false
  }),
  (req, res) => {
    try {
      const user = req.user;
      const token = generateToken(user);
      const frontendURL = process.env.FRONTEND_URL || 'http://localhost:5173';
      res.redirect(`${frontendURL}/social-callback?token=${token}&user=${encodeURIComponent(JSON.stringify(user))}`);
    } catch (err) {
      console.error('GitHub callback error:', err);
      res.redirect('/login');
    }
  }
);

// ============ AUTH ROUTES (legacy – kept for compatibility) ============

// Register
app.post('/api/auth/register', async (req, res) => {
  const { email, password, full_name, phone, role } = req.body;
  
  if (!email || !password || !full_name || !phone) {
    return res.status(400).json({ error: 'Email, password, full name, and phone are required' });
  }
  
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    const user = await registerUser(email, password, full_name, phone, role);
    res.status(201).json({ message: 'User created successfully', user });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Login (legacy – frontend now uses Clerk)
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const key = email.toLowerCase().trim();
  const now = Date.now();

  if (loginAttempts[key] && loginAttempts[key].lockedUntil > now) {
    const minutesLeft = Math.ceil((loginAttempts[key].lockedUntil - now) / 60000);
    return res.status(429).json({ 
      error: `Too many failed attempts. Account locked. Try again in ${minutesLeft} minute(s).` 
    });
  }

  if (loginAttempts[key] && loginAttempts[key].lockedUntil && loginAttempts[key].lockedUntil <= now) {
    delete loginAttempts[key];
  }

  try {
    const result = await loginUser(email, password);
    if (loginAttempts[key]) delete loginAttempts[key];
    res.json(result);
  } catch (err) {
    if (!loginAttempts[key]) {
      loginAttempts[key] = { attempts: 1, lockedUntil: null };
    } else {
      loginAttempts[key].attempts += 1;
    }

    if (loginAttempts[key].attempts >= MAX_ATTEMPTS) {
      loginAttempts[key].lockedUntil = now + LOCK_TIME;
      return res.status(429).json({ 
        error: `Too many failed attempts. Account locked for 15 minutes.` 
      });
    }

    const attemptsLeft = MAX_ATTEMPTS - loginAttempts[key].attempts;
    res.status(401).json({ 
      error: `Invalid credentials. ${attemptsLeft} attempt(s) left before lockout.` 
    });
  }
});

// ============ IMAGE UPLOAD ROUTE ============
app.post('/api/upload/multiple', authenticate, adUpload.array('images', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    // Map the uploaded files to their relative URLs
    const imageUrls = req.files.map(file => `/uploads/ads/${file.filename}`);

    res.json({
      success: true,
      imageUrls: imageUrls
    });
  } catch (err) {
    console.error('Image upload error:', err);
    res.status(500).json({ error: 'Failed to upload images' });
  }
});

// ============ SOCIAL LOGIN ROUTES (legacy) ============

app.get('/api/auth/google',
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

app.get('/api/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/login' }),
  (req, res) => {
    try {
      const { token, user } = req.user;
      const userEncoded = encodeURIComponent(JSON.stringify(user));
      res.redirect(`http://localhost:5173/social-callback?token=${token}&user=${userEncoded}`);
    } catch (err) {
      console.error('Google callback error:', err);
      res.redirect('http://localhost:5173/login');
    }
  }
);

app.get('/api/auth/github',
  passport.authenticate('github', { scope: ['user:email'] })
);

app.get('/api/auth/github/callback',
  passport.authenticate('github', { failureRedirect: '/login' }),
  (req, res) => {
    try {
      const { token, user } = req.user;
      const userEncoded = encodeURIComponent(JSON.stringify(user));
      res.redirect(`http://localhost:5173/social-callback?token=${token}&user=${userEncoded}`);
    } catch (err) {
      console.error('GitHub callback error:', err);
      res.redirect('http://localhost:5173/login');
    }
  }
);

// ============ HOSTEL ROUTES ============

// ✅ Get all hostels (includes owner info + owner_id for frontend navigation)
app.get('/api/hostels', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        h.*,
        h.owner_id,
        COALESCE(h.rating, 0) as rating,
        COALESCE(h.review_count, 0) as review_count,
        u.full_name as owner_name,
        u.email as owner_email,
        u.phone as owner_phone
      FROM hostels h
      LEFT JOIN users u ON h.owner_id = u.id
      ORDER BY h.id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch hostels' });
  }
});

// ✅ Get single hostel WITH rooms AND owner info
app.get('/api/hostels/:id', async (req, res) => {
  const { id } = req.params;
  try {
    // 1. Get the hostel with owner info
    const hostelResult = await pool.query(
      `SELECT h.*, 
        u.full_name as owner_name, 
        u.email as owner_email,
        u.phone as owner_phone,
        u.created_at as owner_since
       FROM hostels h
       LEFT JOIN users u ON h.owner_id = u.id
       WHERE h.id = $1`,
      [id]
    );
    if (hostelResult.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }
    
    const hostel = hostelResult.rows[0];
    const roomsResult = await pool.query('SELECT * FROM rooms WHERE hostel_id = $1', [id]);
    hostel.rooms = roomsResult.rows;

    res.json(hostel);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch hostel' });
  }
});

// Public route to get rooms for a hostel (for students)
app.get('/api/hostels/:id/rooms', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      'SELECT * FROM rooms WHERE hostel_id = $1 ORDER BY created_at DESC',
      [id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching rooms:', err);
    res.status(500).json({ error: 'Failed to fetch rooms' });
  }
});

app.post('/api/hostels', authenticate, async (req, res) => {
  const { 
    name, address, city, state, zip_code, description, 
    amenities, images, available, category,
    rooms
  } = req.body;

  if (!name || !address || !city) {
    return res.status(400).json({ error: 'Name, address, and city are required' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only hostel owners or admins can add hostels' });
  }

  let calculatedBasePrice = 0;
  if (rooms && Array.isArray(rooms) && rooms.length > 0) {
    const room = rooms[0];
    calculatedBasePrice = parseFloat(room.price_1_in_room || room.price_2_in_room || room.price_3_in_room || 0);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `INSERT INTO hostels (name, address, city, state, zip_code, description, price_per_year, amenities, owner_id, images, available, category)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        name, address, city, state, zip_code, description,
        calculatedBasePrice,
        amenities || [], req.user.id,
        images || [], available !== false, category || 'hostel'
      ]
    );

    const hostelId = result.rows[0].id;

    if (rooms && Array.isArray(rooms) && rooms.length > 0) {
      for (const room of rooms) {
        await client.query(
          `INSERT INTO rooms (hostel_id, name, type, price_1_in_room, price_2_in_room, price_3_in_room, capacity, available, total_rooms, description, amenities, images)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            hostelId,
            room.name || 'Standard Room',
            room.type || 'standard',
            parseFloat(room.price_1_in_room) || 0,
            parseFloat(room.price_2_in_room) || 0,
            parseFloat(room.price_3_in_room) || 0,
            parseInt(room.capacity) || 3,
            parseInt(room.available) || 10,
            parseInt(room.total_rooms) || 10,
            room.description || '',
            room.amenities || [],
            room.images || []
          ]
        );
      }
    }

    await client.query('COMMIT');
    console.log('Hostel created:', result.rows[0].name, 'Base Price:', calculatedBasePrice);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error creating hostel:', err);
    res.status(500).json({ error: 'Failed to create hostel' });
  } finally {
    client.release();
  }
});

app.put('/api/hostels/:id', authenticate, async (req, res) => {
  const { id } = req.params;
  const updates = req.body;
  
  try {
    const check = await pool.query('SELECT owner_id FROM hostels WHERE id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }
    if (check.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const fields = [];
    const values = [];
    let paramCount = 1;

    const pushField = (col, val) => {
      fields.push(`${col} = $${paramCount++}`);
      values.push(val);
    };

    if (updates.name !== undefined) pushField('name', updates.name);
    if (updates.address !== undefined) pushField('address', updates.address);
    if (updates.city !== undefined) pushField('city', updates.city);
    if (updates.state !== undefined) pushField('state', updates.state);
    if (updates.zip_code !== undefined) pushField('zip_code', updates.zip_code);
    if (updates.description !== undefined) pushField('description', updates.description);
    if (updates.price_per_year !== undefined) pushField('price_per_year', parseFloat(updates.price_per_year));
    if (updates.amenities !== undefined) pushField('amenities', updates.amenities || []);
    if (updates.images !== undefined) pushField('images', updates.images || []);
    if (updates.available !== undefined) pushField('available', updates.available === true || updates.available === 'true');
    if (updates.category !== undefined) pushField('category', updates.category || 'hostel');

    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    values.push(id);
    const query = `UPDATE hostels SET ${fields.join(', ')} WHERE id = $${paramCount} RETURNING *`;
    const result = await pool.query(query, values);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }
    
    res.json({ 
      message: 'Hostel updated successfully', 
      hostel: result.rows[0] 
    });
  } catch (err) {
    console.error('Error updating hostel:', err);
    res.status(500).json({ error: 'Failed to update hostel' });
  }
});

app.delete('/api/hostels/:id', authenticate, async (req, res) => {
  const { id } = req.params;
  try {
    const check = await pool.query('SELECT owner_id FROM hostels WHERE id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }
    if (check.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await pool.query('DELETE FROM hostels WHERE id = $1', [id]);
    res.json({ message: 'Hostel deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete hostel' });
  }
});

// ============ OWNER ROUTES ============

// Get owner info for a specific hostel (public)
app.get('/api/hostels/:id/owner', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT 
        u.id,
        u.full_name,
        u.email,
        u.phone,
        u.created_at,
        h.name as hostel_name
       FROM hostels h
       JOIN users u ON h.owner_id = u.id
       WHERE h.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Owner not found for this hostel' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error fetching owner info:', err);
    res.status(500).json({ error: 'Failed to fetch owner info' });
  }
});

// Get all hostels managed by a specific owner (public)
app.get('/api/owners/:ownerId/hostels', async (req, res) => {
  const { ownerId } = req.params;
  try {
    const ownerCheck = await pool.query(
      `SELECT id, full_name, email, phone, created_at 
       FROM users 
       WHERE id = $1 AND role = 'owner'`,
      [ownerId]
    );

    if (ownerCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Owner not found' });
    }

    const hostels = await pool.query(
      `SELECT id, name, city, state, address, images, price_per_year, 
              rating, review_count, available, category, is_premium, premium_tier
       FROM hostels 
       WHERE owner_id = $1 
       ORDER BY id DESC`,
      [ownerId]
    );

    res.json({
      owner: ownerCheck.rows[0],
      hostels: hostels.rows,
      totalHostels: hostels.rows.length
    });
  } catch (err) {
    console.error('Error fetching owner hostels:', err);
    res.status(500).json({ error: 'Failed to fetch owner hostels' });
  }
});

// Get owner stats (public - for owner profile page)
app.get('/api/owners/:ownerId/stats', async (req, res) => {
  const { ownerId } = req.params;
  try {
    const hostelsCount = await pool.query(
      'SELECT COUNT(*) as total FROM hostels WHERE owner_id = $1',
      [ownerId]
    );

    const avgRating = await pool.query(
      `SELECT ROUND(AVG(rating)::numeric, 1) as avg_rating
       FROM hostels WHERE owner_id = $1 AND rating > 0`,
      [ownerId]
    );

    const totalReviews = await pool.query(
      `SELECT COALESCE(SUM(review_count), 0) as total_reviews
       FROM hostels WHERE owner_id = $1`,
      [ownerId]
    );

    res.json({
      totalHostels: parseInt(hostelsCount.rows[0].total),
      averageRating: parseFloat(avgRating.rows[0].avg_rating) || 0,
      totalReviews: parseInt(totalReviews.rows[0].total_reviews) || 0
    });
  } catch (err) {
    console.error('Error fetching owner stats:', err);
    res.status(500).json({ error: 'Failed to fetch owner stats' });
  }
});

// ============ USER ROUTES ============

app.get('/api/users', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, email, full_name, role, phone, created_at FROM users');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

app.get('/api/users/profile', authenticate, async (req, res) => {
  const userId = req.user.id;

  try {
    const result = await pool.query(
      `SELECT id, email, full_name, phone, role, created_at 
       FROM users 
       WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Get profile error:', err);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

app.put('/api/users/profile', authenticate, async (req, res) => {
  const { full_name, phone } = req.body;
  const userId = req.user.id;

  try {
    const result = await pool.query(
      `UPDATE users 
       SET full_name = $1, phone = $2 
       WHERE id = $3 
       RETURNING id, email, full_name, phone, role, created_at`,
      [full_name, phone, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      message: 'Profile updated successfully',
      user: result.rows[0]
    });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// ============ BOOKING / MY-BOOKINGS (legacy endpoints) ============

app.get('/api/my-bookings', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT bookings.*, 
        hostels.name as hostel_name, 
        hostels.city, 
        hostels.address,
        hostels.price_per_year
       FROM bookings 
       JOIN hostels ON bookings.hostel_id = hostels.id
       WHERE bookings.user_id = $1
       ORDER BY bookings.created_at DESC`,
      [req.user.id]
    );
    
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching bookings:', err);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

app.get('/api/bookings/:id', authenticate, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT bookings.*, 
        hostels.name as hostel_name, 
        hostels.city, 
        hostels.address,
        hostels.price_per_year,
        users.full_name as user_name,
        users.email as user_email
       FROM bookings 
       JOIN hostels ON bookings.hostel_id = hostels.id
       JOIN users ON bookings.user_id = users.id
       WHERE bookings.id = $1 AND (bookings.user_id = $2 OR $2 IN (SELECT id FROM users WHERE role = 'admin'))`,
      [id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error fetching booking details:', err);
    res.status(500).json({ error: 'Failed to fetch booking' });
  }
});

app.put('/api/bookings/:id/cancel', authenticate, async (req, res) => {
  const { id } = req.params;
  try {
    const booking = await pool.query(
      'SELECT * FROM bookings WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );
    if (booking.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found or unauthorized' });
    }

    if (booking.rows[0].status === 'cancelled') {
      return res.status(400).json({ error: 'Booking already cancelled' });
    }

    if (new Date(booking.rows[0].check_in_date) < new Date()) {
      return res.status(400).json({ error: 'Cannot cancel past bookings' });
    }

    const result = await pool.query(
      'UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *',
      ['cancelled', id]
    );

    if (result.rows[0]) {
      const b = result.rows[0];
      const hostelResult = await pool.query('SELECT name FROM hostels WHERE id = $1', [b.hostel_id]);
      const userResult = await pool.query('SELECT email, full_name, phone FROM users WHERE id = $1', [req.user.id]);
      
      if (userResult.rows.length > 0 && userResult.rows[0].phone) {
        const bookingData = {
          hostel_name: hostelResult.rows[0]?.name || 'Hostel',
          check_in_date: b.check_in_date,
          check_out_date: b.check_out_date,
          booking_id: b.id
        };
        
        sendUserBookingCancellation(userResult.rows[0].phone, bookingData).catch(err => {
          console.error('Failed to send cancellation SMS:', err);
        });
      }
    }

    res.json({
      message: 'Booking cancelled successfully',
      booking: result.rows[0]
    });
  } catch (err) {
    console.error('Error cancelling booking:', err);
    res.status(500).json({ error: 'Failed to cancel booking' });
  }
});

// ============ WISHLIST ROUTES ============
app.get('/api/wishlist/check/:hostelId', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM wishlists WHERE user_id = $1 AND hostel_id = $2',
      [req.user.id, req.params.hostelId]
    );
    res.json({ isWishlisted: result.rows.length > 0 });
  } catch (err) {
    console.error('Wishlist check error:', err);
    res.status(500).json({ error: 'Failed to check wishlist' });
  }
});

app.post('/api/wishlist/toggle', authenticate, async (req, res) => {
  const { hostelId } = req.body;
  try {
    const existing = await pool.query(
      'SELECT * FROM wishlists WHERE user_id = $1 AND hostel_id = $2',
      [req.user.id, hostelId]
    );

    if (existing.rows.length > 0) {
      await pool.query('DELETE FROM wishlists WHERE user_id = $1 AND hostel_id = $2', [req.user.id, hostelId]);
      res.json({ isWishlisted: false });
    } else {
      await pool.query('INSERT INTO wishlists (user_id, hostel_id) VALUES ($1, $2)', [req.user.id, hostelId]);
      res.json({ isWishlisted: true });
    }
  } catch (err) {
    console.error('Wishlist toggle error:', err);
    res.status(500).json({ error: 'Failed to toggle wishlist' });
  }
});

app.get('/api/wishlist', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT h.* FROM hostels h
       JOIN wishlists w ON h.id = w.hostel_id
       WHERE w.user_id = $1 ORDER BY w.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Wishlist fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch wishlist' });
  }
});

// ============ AD ROUTES ============
app.get('/api/ads', async (req, res) => {
  const { position } = req.query;
  try {
    let query = 'SELECT * FROM ads WHERE active = true';
    let params = [];
    
    if (position) {
      query += ' AND position = $1';
      params.push(position);
    }
    
    query += ' ORDER BY created_at DESC LIMIT 1';
    
    const result = await pool.query(query, params);
    res.json(result.rows[0] || null);
  } catch (err) {
    console.error('Ad fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch ads' });
  }
});


// ============ ADMIN DASHBOARD STATS ============
app.get('/api/admin/stats', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }
  try {
    // Use safe fallbacks in case tables are empty or missing
    let totalUsers = 0;
    let totalHostels = 0;
    let totalBookings = 0;
    let totalRevenue = 0;

    try {
      const usersCount = await pool.query('SELECT COUNT(*) FROM users');
      totalUsers = parseInt(usersCount.rows[0].count) || 0;
    } catch (e) { console.log('Users table issue'); }

    try {
      const hostelsCount = await pool.query('SELECT COUNT(*) FROM hostels');
      totalHostels = parseInt(hostelsCount.rows[0].count) || 0;
    } catch (e) { console.log('Hostels table issue'); }

    try {
      const bookingsCount = await pool.query('SELECT COUNT(*) FROM bookings');
      totalBookings = parseInt(bookingsCount.rows[0].count) || 0;
    } catch (e) { console.log('Bookings table issue'); }

    try {
      // Try total_price first, if it fails, try price
      const revenue = await pool.query('SELECT SUM(total_price) FROM bookings WHERE status = $1', ['confirmed']);
      totalRevenue = parseFloat(revenue.rows[0].sum) || 0;
    } catch (e) { console.log('Revenue calculation issue'); }

    res.json({
      totalUsers,
      totalHostels,
      totalBookings,
      totalRevenue
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.json({ totalUsers: 0, totalHostels: 0, totalBookings: 0, totalRevenue: 0 }); // Send 0s instead of crashing
  }
});

// ============ ADMIN: GET ALL USERS ============
app.get('/api/admin/users', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }
  try {
    const result = await pool.query(
      'SELECT id, email, full_name, role, phone, created_at FROM users ORDER BY created_at DESC'
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// ============ REVIEW ROUTES ============

app.get('/api/hostels/:id/reviews', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT reviews.*, 
        users.full_name as user_name,
        users.email as user_email
       FROM reviews 
       JOIN users ON reviews.user_id = users.id 
       WHERE hostel_id = $1
       ORDER BY reviews.created_at DESC`,
      [id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

app.get('/api/hostels/:id/rating', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT 
        COUNT(*) as total_reviews,
        ROUND(AVG(rating)::numeric, 1) as average_rating
       FROM reviews 
       WHERE hostel_id = $1`,
      [id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch rating' });
  }
});

app.post('/api/hostels/:id/reviews', authenticate, async (req, res) => {
  const { id } = req.params;
  const { rating, comment } = req.body;

  if (req.user.role !== 'student' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only students can leave reviews' });
  }

  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5' });
  }

  try {
    const hostel = await pool.query('SELECT * FROM hostels WHERE id = $1', [id]);
    if (hostel.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }

    const existingReview = await pool.query(
      'SELECT * FROM reviews WHERE hostel_id = $1 AND user_id = $2',
      [id, req.user.id]
    );

    let result;
    if (existingReview.rows.length > 0) {
      result = await pool.query(
        `UPDATE reviews 
         SET rating = $1, comment = $2, updated_at = CURRENT_TIMESTAMP
         WHERE hostel_id = $3 AND user_id = $4
         RETURNING *`,
        [rating, comment, id, req.user.id]
      );
    } else {
      result = await pool.query(
        `INSERT INTO reviews (hostel_id, user_id, rating, comment)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [id, req.user.id, rating, comment]
      );
    }

    const ratingResult = await pool.query(
      `SELECT 
        COUNT(*) as total_reviews,
        ROUND(AVG(rating)::numeric, 1) as average_rating
       FROM reviews 
       WHERE hostel_id = $1`,
      [id]
    );

    await pool.query(
      `UPDATE hostels 
       SET rating = $1, total_reviews = $2
       WHERE id = $3`,
      [ratingResult.rows[0].average_rating || 0, parseInt(ratingResult.rows[0].total_reviews) || 0, id]
    );

    res.status(201).json({
      message: existingReview.rows.length > 0 ? 'Review updated!' : 'Review added!',
      review: result.rows[0]
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add review' });
  }
});

app.delete('/api/reviews/:id', authenticate, async (req, res) => {
  const { id } = req.params;
  try {
    const review = await pool.query('SELECT * FROM reviews WHERE id = $1', [id]);
    if (review.rows.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }

    if (review.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await pool.query('DELETE FROM reviews WHERE id = $1', [id]);
    res.json({ message: 'Review deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

// ============ ADMIN: GET ALL HOSTELS ============
app.get('/api/admin/hostels', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }
  try {
    const result = await pool.query(`
      SELECT h.*, u.full_name as owner_name, u.email as owner_email
      FROM hostels h
      LEFT JOIN users u ON h.owner_id = u.id
      ORDER BY h.id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Admin hostels error:', err);
    res.status(500).json({ error: 'Failed to fetch hostels' });
  }
});

// ============ ADMIN: GET ALL BOOKINGS ============
app.get('/api/admin/bookings', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }
  try {
    const result = await pool.query(`
      SELECT b.*, 
             h.name as hostel_name,
             u.full_name as user_name,
             u.email as user_email
      FROM bookings b
      LEFT JOIN hostels h ON b.hostel_id = h.id
      LEFT JOIN users u ON b.user_id = u.id
      ORDER BY b.created_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Admin bookings error:', err);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// ============ ERROR HANDLING ============
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ============ START SERVER ============
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/api/health`);
  console.log(`Hostels: http://localhost:${PORT}/api/hostels`);
  console.log(`Users: http://localhost:${PORT}/api/users`);
  console.log(`Auth: http://localhost:${PORT}/api/auth`);
  console.log(`Bookings: http://localhost:${PORT}/api/my-bookings`);
});