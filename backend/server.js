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

const bookingRoutes = require('./src/routes/bookingRoutes');
app.use('/api/bookings', bookingRoutes);

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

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

// ============ TOKEN GENERATION ============
const generateToken = (user) => {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

// ============ AUTH FUNCTIONS ============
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

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];
  const decoded = verifyToken(token);

  if (!decoded) {
    return res.status(401).json({ error: 'Invalid token' });
  }

  const result = await pool.query('SELECT id, email, full_name, role FROM users WHERE id = $1', [decoded.userId]);
  if (result.rows.length === 0) {
    return res.status(401).json({ error: 'User not found' });
  }

  req.user = result.rows[0];
  next();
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

// Google Callback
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

// ============ AUTH ROUTES ============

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

// Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const key = email.toLowerCase().trim();
  const now = Date.now();

  // 1. Check if the user is currently locked out
  if (loginAttempts[key] && loginAttempts[key].lockedUntil > now) {
    const minutesLeft = Math.ceil((loginAttempts[key].lockedUntil - now) / 60000);
    return res.status(429).json({ 
      error: `Too many failed attempts. Account locked. Try again in ${minutesLeft} minute(s).` 
    });
  }

  // 2. Clear lock if the time has passed
  if (loginAttempts[key] && loginAttempts[key].lockedUntil && loginAttempts[key].lockedUntil <= now) {
    delete loginAttempts[key];
  }

  try {
    // Try to login (this uses your existing loginUser function)
    const result = await loginUser(email, password);
    
    // 3. SUCCESS: Reset the attempts
    if (loginAttempts[key]) delete loginAttempts[key];
    res.json(result);

  } catch (err) {
    // 4. FAILURE: Record the attempt
    if (!loginAttempts[key]) {
      loginAttempts[key] = { attempts: 1, lockedUntil: null };
    } else {
      loginAttempts[key].attempts += 1;
    }

    // 5. Lock the account if 3 attempts are reached
    if (loginAttempts[key].attempts >= MAX_ATTEMPTS) {
      loginAttempts[key].lockedUntil = now + LOCK_TIME;
      return res.status(429).json({ 
        error: `Too many failed attempts. Account locked for 15 minutes.` 
      });
    }

    // Return specific error with attempts left
    const attemptsLeft = MAX_ATTEMPTS - loginAttempts[key].attempts;
    res.status(401).json({ 
      error: `Invalid credentials. ${attemptsLeft} attempt(s) left before lockout.` 
    });
  }
});

// ============ SOCIAL LOGIN ROUTES ============

// Google Login
app.get('/api/auth/google',
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

// Google Callback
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

// GitHub Login
app.get('/api/auth/github',
  passport.authenticate('github', { scope: ['user:email'] })
);

// GitHub Callback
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

// ✅ UPDATED: Get all hostels (now includes owner info)
app.get('/api/hostels', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        h.*,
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

// ✅ UPDATED: Get single hostel WITH rooms AND owner info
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

    // 2. Get the rooms for this hostel
    const roomsResult = await pool.query('SELECT * FROM rooms WHERE hostel_id = $1', [id]);
    
    // 3. Attach the rooms to the hostel object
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

// Create hostel with room prices
app.post('/api/hostels', authenticate, async (req, res) => {
  const { 
    name, address, city, state, zip_code, description, 
    amenities, images, available, category,
    rooms  // ← Now includes room prices
  } = req.body;

  // 1. Validation (No longer requiring price_per_year from frontend)
  if (!name || !address || !city) {
    return res.status(400).json({ error: 'Name, address, and city are required' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only hostel owners or admins can add hostels' });
  }

  // 2. Automatically calculate the starting/base price from the rooms
  let calculatedBasePrice = 0;
  if (rooms && Array.isArray(rooms) && rooms.length > 0) {
    const room = rooms[0];
    // Use the 1-in-a-room price, or 2-in-a-room, or 3-in-a-room, whichever is set first
    calculatedBasePrice = parseFloat(room.price_1_in_room || room.price_2_in_room || room.price_3_in_room || 0);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 3. Insert the hostel with the calculated price
    const result = await client.query(
      `INSERT INTO hostels (name, address, city, state, zip_code, description, price_per_year, amenities, owner_id, images, available, category)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        name, address, city, state, zip_code, description,
        calculatedBasePrice, // ← Using the calculated price here
        amenities || [], req.user.id,
        images || [], available !== false, category || 'hostel'
      ]
    );

    const hostelId = result.rows[0].id;

    // 4. Insert rooms with per-occupancy prices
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

// Update hostel
app.put('/api/hostels/:id', authenticate, async (req, res) => {
  const { id } = req.params;
  const updates = req.body;
  
  console.log('Updating hostel ID:', id);
  console.log('Fields to update:', Object.keys(updates));
  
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

    if (updates.name !== undefined) {
      fields.push(`name = $${paramCount++}`);
      values.push(updates.name);
    }
    if (updates.address !== undefined) {
      fields.push(`address = $${paramCount++}`);
      values.push(updates.address);
    }
    if (updates.city !== undefined) {
      fields.push(`city = $${paramCount++}`);
      values.push(updates.city);
    }
    if (updates.state !== undefined) {
      fields.push(`state = $${paramCount++}`);
      values.push(updates.state);
    }
    if (updates.zip_code !== undefined) {
      fields.push(`zip_code = $${paramCount++}`);
      values.push(updates.zip_code);
    }
    if (updates.description !== undefined) {
      fields.push(`description = $${paramCount++}`);
      values.push(updates.description);
    }
    if (updates.price_per_year !== undefined) {
      fields.push(`price_per_year = $${paramCount++}`);
      values.push(parseFloat(updates.price_per_year));
    }
    if (updates.amenities !== undefined) {
      fields.push(`amenities = $${paramCount++}`);
      values.push(updates.amenities || []);
    }
    if (updates.images !== undefined) {
      fields.push(`images = $${paramCount++}`);
      values.push(updates.images || []);
    }
    if (updates.available !== undefined) {
      fields.push(`available = $${paramCount++}`);
      values.push(updates.available === true || updates.available === 'true');
    }
    if (updates.category !== undefined) {
      fields.push(`category = $${paramCount++}`);
      values.push(updates.category || 'hostel');
    }

    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    values.push(id);
    const query = `UPDATE hostels SET ${fields.join(', ')} WHERE id = $${paramCount} RETURNING *`;
    
    console.log('Query:', query);
    console.log('Values:', values);

    const result = await pool.query(query, values);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }
    
    console.log('Hostel updated:', result.rows[0].name, 'Category:', result.rows[0].category);
    res.json({ 
      message: 'Hostel updated successfully', 
      hostel: result.rows[0] 
    });
  } catch (err) {
    console.error('Error updating hostel:', err);
    res.status(500).json({ error: 'Failed to update hostel' });
  }
});

// Delete hostel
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

// ============ ✅ NEW: OWNER ROUTES ============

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

// Get user profile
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

// Update user profile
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

// ============ BOOKING ROUTES ============
// (Handled entirely by bookingRoutes.js, do not duplicate them here)

// Get user's bookings
app.get('/api/my-bookings', authenticate, async (req, res) => {
  try {
    console.log('Fetching bookings for user:', req.user.id);
    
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
    
    console.log('Bookings found:', result.rows.length);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching bookings:', err);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// Get booking details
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

// Cancel booking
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
      const booking = result.rows[0];
      const hostelResult = await pool.query('SELECT name FROM hostels WHERE id = $1', [booking.hostel_id]);
      const userResult = await pool.query('SELECT email, full_name, phone FROM users WHERE id = $1', [req.user.id]);
      
      if (userResult.rows.length > 0 && userResult.rows[0].phone) {
        const bookingData = {
          hostel_name: hostelResult.rows[0]?.name || 'Hostel',
          check_in_date: booking.check_in_date,
          check_out_date: booking.check_out_date,
          booking_id: booking.id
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

// ============ REVIEW ROUTES ============

// Get all reviews for a hostel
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

// Get average rating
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

// Add review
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

// Delete review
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

    const hostelId = review.rows[0].hostel_id;
    await pool.query('DELETE FROM reviews WHERE id = $1', [id]);

    const ratingResult = await pool.query(
      `SELECT 
        COUNT(*) as total_reviews,
        ROUND(AVG(rating)::numeric, 1) as average_rating
       FROM reviews 
       WHERE hostel_id = $1`,
      [hostelId]
    );

    await pool.query(
      `UPDATE hostels 
       SET rating = $1, total_reviews = $2
       WHERE id = $3`,
      [ratingResult.rows[0].average_rating || 0, parseInt(ratingResult.rows[0].total_reviews) || 0, hostelId]
    );

    res.json({ message: 'Review deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

// ============ IMAGE UPLOAD ROUTE ============
const { upload, uploadMultiple, uploadToSupabase } = require('./upload');

app.post('/api/upload/multiple', authenticate, async (req, res) => {
  try {
    uploadMultiple(req, res, async function(err) {
      if (err) {
        console.error('Multer error:', err);
        return res.status(400).json({ error: err.message || 'Upload failed' });
      }

      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: 'No images uploaded' });
      }

      console.log(`Uploading ${req.files.length} images to Supabase...`);

      const uploadedImages = [];
      for (const file of req.files) {
        try {
          const publicUrl = await uploadToSupabase(file);
          uploadedImages.push({
            url: publicUrl,
            filename: file.originalname
          });
          console.log(`Uploaded: ${file.originalname} -> ${publicUrl}`);
        } catch (uploadError) {
          console.error('Upload to Supabase failed:', uploadError);
        }
      }

      if (uploadedImages.length === 0) {
        return res.status(500).json({ error: 'No images could be uploaded' });
      }

      const imageUrls = uploadedImages.map(img => img.url);
      
      console.log(`Successfully uploaded ${imageUrls.length} images`);
      
      res.status(200).json({
        success: true,
        message: `${imageUrls.length} images uploaded successfully`,
        images: uploadedImages,
        imageUrls: imageUrls
      });
    });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: err.message || 'Upload failed' });
  }
});

// ============ AD UPLOAD ROUTE ============
app.post('/api/upload/ad', authenticate, adUpload.single('file'), async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileUrl = `/uploads/ads/${req.file.filename}`;
    const isVideo = req.file.mimetype.startsWith('video/');

    res.json({
      success: true,
      url: fileUrl,
      type: isVideo ? 'video' : 'image',
      filename: req.file.filename
    });

  } catch (err) {
    console.error('Ad upload error:', err);
    res.status(500).json({ error: 'Failed to upload file' });
  }
});

// ============ PAYSTACK PAYMENT ROUTES ============

const Paystack = require('paystack')(process.env.PAYSTACK_SECRET_KEY);

app.post('/api/paystack/initialize', authenticate, async (req, res) => {
  const { bookingId, amount, email } = req.body;

  try {
    const booking = await pool.query(
      `SELECT bookings.*, hostels.name as hostel_name 
       FROM bookings 
       JOIN hostels ON bookings.hostel_id = hostels.id 
       WHERE bookings.id = $1 AND bookings.user_id = $2`,
      [bookingId, req.user.id]
    );

    if (booking.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const response = await Paystack.transaction.initialize({
      amount: Math.round(parseFloat(amount) * 100),
      email: email || req.user.email,
      metadata: {
        bookingId: bookingId,
        userId: req.user.id,
        hostelName: booking.rows[0].hostel_name
      },
      callback_url: `${process.env.FRONTEND_URL}/paystack-callback`,
    });

    res.json({
      authorization_url: response.data.authorization_url,
      reference: response.data.reference,
    });

  } catch (err) {
    console.error('Paystack error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/paystack/verify/:reference', authenticate, async (req, res) => {
  const { reference } = req.params;

  try {
    const response = await Paystack.transaction.verify(reference);

    if (response.data.status === 'success') {
      const bookingId = response.data.metadata?.bookingId;

      if (bookingId) {
        await pool.query(
          'UPDATE bookings SET status = $1, payment_status = $2 WHERE id = $3',
          ['confirmed', 'paid', bookingId]
        );

        res.json({ 
          success: true, 
          message: 'Payment successful! Booking confirmed.',
          bookingId: bookingId
        });
      } else {
        res.json({ success: false, message: 'Booking ID not found' });
      }
    } else {
      res.json({ success: false, message: 'Payment not successful' });
    }
  } catch (err) {
    console.error('Verification error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ============ ADMIN ROUTES ============

app.get('/api/admin/stats', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const usersResult = await pool.query('SELECT COUNT(*) as total FROM users');
    const hostelsResult = await pool.query('SELECT COUNT(*) as total FROM hostels');
    const bookingsResult = await pool.query('SELECT COUNT(*) as total FROM bookings');
    const reviewsResult = await pool.query('SELECT COUNT(*) as total FROM reviews');

    const topHostels = await pool.query(
      `SELECT id, name, city, rating, total_reviews, price_per_year
       FROM hostels 
       WHERE total_reviews > 0 
       ORDER BY rating DESC 
       LIMIT 5`
    );

    res.json({
      stats: {
        totalUsers: parseInt(usersResult.rows[0].total),
        totalHostels: parseInt(hostelsResult.rows[0].total),
        totalBookings: parseInt(bookingsResult.rows[0].total),
        totalReviews: parseInt(reviewsResult.rows[0].total),
      },
      topHostels: topHostels.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch admin stats' });
  }
});

app.get('/api/admin/users', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const result = await pool.query(
      `SELECT id, email, full_name, role, phone, created_at 
       FROM users 
       ORDER BY created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

app.put('/api/admin/users/:id/role', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { id } = req.params;
  const { role } = req.body;

  const validRoles = ['student', 'owner', 'admin'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }

  try {
    const result = await pool.query(
      'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, email, full_name, role',
      [role, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ message: 'User role updated', user: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

app.delete('/api/admin/users/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { id } = req.params;

  try {
    const result = await pool.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

app.get('/api/admin/hostels', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const result = await pool.query(
      `SELECT h.*, u.full_name as owner_name 
       FROM hostels h
       LEFT JOIN users u ON h.owner_id = u.id
       ORDER BY h.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch hostels' });
  }
});

app.delete('/api/admin/hostels/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { id } = req.params;

  try {
    const result = await pool.query('DELETE FROM hostels WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }
    res.json({ message: 'Hostel deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete hostel' });
  }
});

// ============ ADMIN BOOKING MANAGEMENT ============

app.get('/api/admin/bookings', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const result = await pool.query(
      `SELECT bookings.*, 
        hostels.name as hostel_name, 
        users.full_name as user_name,
        users.email as user_email,
        users.phone as user_phone
       FROM bookings 
       JOIN hostels ON bookings.hostel_id = hostels.id
       JOIN users ON bookings.user_id = users.id
       ORDER BY bookings.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

app.put('/api/admin/bookings/:id/status', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { id } = req.params;
  const { status } = req.body;

  const validStatuses = ['pending', 'confirmed', 'cancelled', 'completed'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  try {
    const result = await pool.query(
      'UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const booking = result.rows[0];

    const hostelResult = await pool.query(
      'SELECT name FROM hostels WHERE id = $1',
      [booking.hostel_id]
    );

    const userResult = await pool.query(
      'SELECT id, email, full_name, phone FROM users WHERE id = $1',
      [booking.user_id]
    );

    console.log('Booking Status Update:');
    console.log('Booking ID:', booking.id);
    console.log('New Status:', booking.status);
    console.log('User Phone:', userResult.rows[0]?.phone || 'No phone found');

    if (userResult.rows.length > 0 && userResult.rows[0].phone) {
      const bookingData = {
        hostel_name: hostelResult.rows[0]?.name || 'Hostel',
        check_in_date: booking.check_in_date,
        check_out_date: booking.check_out_date,
        total_price: booking.total_price,
        booking_id: booking.id
      };

      if (booking.status === 'confirmed') {
        console.log('Sending CONFIRMATION SMS to:', userResult.rows[0].phone);
        try {
          await sendUserBookingConfirmation(userResult.rows[0].phone, bookingData);
          console.log('Confirmation SMS sent successfully');
        } catch (err) {
          console.error('Failed to send confirmation SMS:', err);
        }
      }

      if (booking.status === 'cancelled') {
        console.log('Sending CANCELLATION SMS to:', userResult.rows[0].phone);
        try {
          await sendUserBookingCancellation(userResult.rows[0].phone, bookingData);
          console.log('Cancellation SMS sent successfully');
        } catch (err) {
          console.error('Failed to send cancellation SMS:', err);
        }
      }
    } else {
      console.log('User phone number not found in database');
    }

    res.json({
      message: `Booking ${status} successfully`,
      booking: result.rows[0],
      sms_sent: userResult.rows[0]?.phone ? true : false
    });

  } catch (err) {
    console.error('Error updating booking status:', err);
    res.status(500).json({ error: 'Failed to update booking status' });
  }
});

// ============ AD ROUTES ============

app.get('/api/ads', async (req, res) => {
  try {
    const { position } = req.query;
    let query = 'SELECT * FROM ads WHERE active = true';
    if (position) {
      query += ` AND position = '${position}'`;
    }
    query += ' ORDER BY created_at DESC';
    
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching ads:', err);
    res.status(500).json({ error: 'Failed to fetch ads' });
  }
});

app.post('/api/ads', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { title, description, image, link, position, price, active } = req.body;

  try {
    const result = await pool.query(
      `INSERT INTO ads (title, description, image, link, position, price, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [title, description, image, link, position, parseFloat(price), active !== false]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error creating ad:', err);
    res.status(500).json({ error: 'Failed to create ad' });
  }
});

app.put('/api/ads/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { id } = req.params;
  const { title, description, image, link, position, price, active } = req.body;

  try {
    const result = await pool.query(
      `UPDATE ads 
       SET title = $1, description = $2, image = $3, link = $4, 
           position = $5, price = $6, active = $7
       WHERE id = $8
       RETURNING *`,
      [title, description, image, link, position, parseFloat(price), active !== false, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error updating ad:', err);
    res.status(500).json({ error: 'Failed to update ad' });
  }
});

app.delete('/api/ads/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { id } = req.params;

  try {
    await pool.query('DELETE FROM ads WHERE id = $1', [id]);
    res.json({ message: 'Ad deleted successfully' });
  } catch (err) {
    console.error('Error deleting ad:', err);
    res.status(500).json({ error: 'Failed to delete ad' });
  }
});

app.post('/api/ads/:id/click', async (req, res) => {
  const { id } = req.params;

  try {
    await pool.query(
      'UPDATE ads SET clicks = clicks + 1 WHERE id = $1',
      [id]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('Error tracking click:', err);
    res.status(500).json({ error: 'Failed to track click' });
  }
});

// ============ PREMIUM ROUTES ============

const checkExpiredPremium = async () => {
  try {
    const result = await pool.query(`
      UPDATE hostels 
      SET is_premium = false, premium_tier = 'free', premium_expiry = NULL
      WHERE premium_expiry IS NOT NULL AND premium_expiry < NOW()
      RETURNING id, name
    `);
    
    if (result.rows.length > 0) {
      console.log(`Auto-expired ${result.rows.length} premium listings:`, 
        result.rows.map(h => h.name).join(', ')
      );
    }
  } catch (err) {
    console.error('Error expiring premium listings:', err);
  }
};

checkExpiredPremium();
setInterval(checkExpiredPremium, 60 * 60 * 1000);

app.post('/api/premium/upgrade', authenticate, async (req, res) => {
  const { hostelId, tier } = req.body;

  console.log('Premium upgrade request:', { hostelId, tier });

  if (!hostelId || !tier) {
    return res.status(400).json({ error: 'Hostel ID and tier are required' });
  }

  if (!['premium', 'vip', 'free'].includes(tier)) {
    return res.status(400).json({ error: 'Invalid tier. Use premium, vip, or free' });
  }

  try {
    const check = await pool.query('SELECT owner_id FROM hostels WHERE id = $1', [hostelId]);
    if (check.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }

    if (check.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    if (tier === 'free') {
      const result = await pool.query(
        `UPDATE hostels 
         SET is_premium = false, premium_tier = 'free', premium_expiry = NULL
         WHERE id = $1
         RETURNING *`,
        [hostelId]
      );
      
      await pool.query(
        `UPDATE premium_subscriptions 
         SET status = 'cancelled' 
         WHERE hostel_id = $1 AND status = 'active'`,
        [hostelId]
      );
      
      return res.json({
        message: 'Premium removed successfully',
        hostel: result.rows[0]
      });
    }

    const startDate = new Date();
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 30);

    const result = await pool.query(
      `UPDATE hostels 
       SET is_premium = true, premium_tier = $1, premium_expiry = $2
       WHERE id = $3
       RETURNING *`,
      [tier, expiryDate, hostelId]
    );

    const price = tier === 'vip' ? 250 : 100;

    const existingSub = await pool.query(
      `SELECT id FROM premium_subscriptions 
       WHERE hostel_id = $1 AND status = 'active'`,
      [hostelId]
    );

    if (existingSub.rows.length > 0) {
      await pool.query(
        `UPDATE premium_subscriptions 
         SET tier = $1, price = $2, end_date = $3, start_date = $4
         WHERE id = $5`,
        [tier, price, expiryDate, startDate, existingSub.rows[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO premium_subscriptions (hostel_id, tier, price, start_date, end_date, status)
         VALUES ($1, $2, $3, $4, $5, 'active')`,
        [hostelId, tier, price, startDate, expiryDate]
      );
    }

    console.log('Hostel upgraded to:', tier, 'expires on:', expiryDate);
    res.json({
      message: `Hostel upgraded to ${tier.toUpperCase()} until ${expiryDate.toLocaleDateString()}!`,
      hostel: result.rows[0],
      expiryDate: expiryDate,
      daysLeft: 30
    });

  } catch (err) {
    console.error('Premium upgrade error:', err);
    res.status(500).json({ error: 'Failed to upgrade hostel: ' + err.message });
  }
});

app.get('/api/premium/stats', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const premiumCount = await pool.query(
      'SELECT COUNT(*) FROM hostels WHERE is_premium = true AND premium_expiry > NOW()'
    );
    const vipCount = await pool.query(
      'SELECT COUNT(*) FROM hostels WHERE premium_tier = $1 AND premium_expiry > NOW()',
      ['vip']
    );
    const revenue = await pool.query(
      'SELECT COALESCE(SUM(price), 0) FROM premium_subscriptions WHERE status = $1',
      ['active']
    );
    const expiredCount = await pool.query(
      'SELECT COUNT(*) FROM hostels WHERE is_premium = true AND premium_expiry < NOW()'
    );

    res.json({
      premiumCount: parseInt(premiumCount.rows[0].count),
      vipCount: parseInt(vipCount.rows[0].count),
      revenue: parseFloat(revenue.rows[0].sum) || 0,
      expiredCount: parseInt(expiredCount.rows[0].count)
    });
  } catch (err) {
    console.error('Error fetching premium stats:', err);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

app.get('/api/premium/hostels', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM hostels 
       WHERE is_premium = true 
       ORDER BY premium_tier DESC, premium_expiry ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching premium hostels:', err);
    res.status(500).json({ error: 'Failed to fetch premium hostels' });
  }
});

app.get('/api/premium/status/:hostelId', authenticate, async (req, res) => {
  const { hostelId } = req.params;

  try {
    const result = await pool.query(
      `SELECT is_premium, premium_tier, premium_expiry FROM hostels WHERE id = $1`,
      [hostelId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }

    const hostel = result.rows[0];
    const now = new Date();
    const expiry = hostel.premium_expiry ? new Date(hostel.premium_expiry) : null;
    const isActive = hostel.is_premium && expiry && expiry > now;
    const daysLeft = isActive ? Math.ceil((expiry - now) / (1000 * 60 * 60 * 24)) : 0;

    res.json({
      isPremium: isActive,
      tier: isActive ? hostel.premium_tier : 'free',
      expiryDate: hostel.premium_expiry,
      daysLeft: daysLeft,
      isExpired: !isActive && hostel.is_premium
    });

  } catch (err) {
    console.error('Error checking premium status:', err);
    res.status(500).json({ error: 'Failed to check premium status' });
  }
});

app.get('/api/premium/expiring', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    const result = await pool.query(
      `SELECT h.*, u.email, u.full_name 
       FROM hostels h
       JOIN users u ON h.owner_id = u.id
       WHERE h.is_premium = true 
         AND h.premium_expiry IS NOT NULL
         AND h.premium_expiry BETWEEN NOW() AND NOW() + INTERVAL '7 days'
       ORDER BY h.premium_expiry ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching expiring premium hostels:', err);
    res.status(500).json({ error: 'Failed to fetch expiring hostels' });
  }
});

// ============ ROOM MANAGEMENT ROUTES ============

app.get('/api/admin/hostels/:id/rooms', authenticate, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only admins and owners can manage rooms' });
  }

  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT * FROM rooms WHERE hostel_id = $1 ORDER BY created_at DESC`,
      [id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching rooms:', err);
    res.status(500).json({ error: 'Failed to fetch rooms' });
  }
});

app.post('/api/admin/hostels/:id/rooms', authenticate, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only admins and owners can manage rooms' });
  }

  const { id } = req.params;
  const { name, type, price, capacity, available, total_rooms, description, amenities, images } = req.body;

  try {
    const hostel = await pool.query('SELECT owner_id FROM hostels WHERE id = $1', [id]);
    if (hostel.rows.length === 0) {
      return res.status(404).json({ error: 'Hostel not found' });
    }

    if (hostel.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const result = await pool.query(
      `INSERT INTO rooms (hostel_id, name, type, price, capacity, available, total_rooms, description, amenities, images)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [id, name, type, parseFloat(price), parseInt(capacity), parseInt(available), parseInt(total_rooms), description, amenities || [], images || []]
    );

    res.status(201).json({
      message: 'Room added successfully!',
      room: result.rows[0]
    });
  } catch (err) {
    console.error('Error adding room:', err);
    res.status(500).json({ error: 'Failed to add room' });
  }
});

app.put('/api/admin/rooms/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only admins and owners can manage rooms' });
  }

  const { id } = req.params;
  const { name, type, price, capacity, available, total_rooms, description, amenities, images } = req.body;

  try {
    const room = await pool.query('SELECT hostel_id FROM rooms WHERE id = $1', [id]);
    if (room.rows.length === 0) {
      return res.status(404).json({ error: 'Room not found' });
    }

    const hostel = await pool.query('SELECT owner_id FROM hostels WHERE id = $1', [room.rows[0].hostel_id]);
    if (hostel.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const result = await pool.query(
      `UPDATE rooms 
       SET name = $1, type = $2, price = $3, capacity = $4, 
           available = $5, total_rooms = $6, description = $7, 
           amenities = $8, images = $9
       WHERE id = $10
       RETURNING *`,
      [name, type, parseFloat(price), parseInt(capacity), 
       parseInt(available), parseInt(total_rooms), description, 
       amenities || [], images || [], id]
    );

    res.json({
      message: 'Room updated successfully!',
      room: result.rows[0]
    });
  } catch (err) {
    console.error('Error updating room:', err);
    res.status(500).json({ error: 'Failed to update room' });
  }
});

app.delete('/api/admin/rooms/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only admins and owners can manage rooms' });
  }

  const { id } = req.params;

  try {
    const room = await pool.query('SELECT hostel_id FROM rooms WHERE id = $1', [id]);
    if (room.rows.length === 0) {
      return res.status(404).json({ error: 'Room not found' });
    }

    const hostel = await pool.query('SELECT owner_id FROM hostels WHERE id = $1', [room.rows[0].hostel_id]);
    if (hostel.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await pool.query('DELETE FROM rooms WHERE id = $1', [id]);
    res.json({ message: 'Room deleted successfully!' });
  } catch (err) {
    console.error('Error deleting room:', err);
    res.status(500).json({ error: 'Failed to delete room' });
  }
});

// ============ OTP ROUTES (For EmailJS) ============

// Check if email exists
app.post('/api/auth/check-email', async (req, res) => {
  const { email } = req.body;
  
  try {
    const result = await pool.query(
      'SELECT id, full_name FROM users WHERE email = $1',
      [email]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No account found with this email' });
    }
    
    res.json({ full_name: result.rows[0].full_name });
  } catch (err) {
    res.status(500).json({ error: 'Failed to check email' });
  }
});

// Store OTP
app.post('/api/auth/store-otp', async (req, res) => {
  const { email, otp, expiresAt } = req.body;
  
  try {
    await pool.query(
      `INSERT INTO otp_store (email, otp, expires_at, created_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (email) DO UPDATE 
       SET otp = $2, expires_at = $3, created_at = NOW()`,
      [email, otp, new Date(expiresAt)]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to store OTP' });
  }
});

// Get user by email
app.post('/api/auth/get-user', async (req, res) => {
  const { email } = req.body;
  
  try {
    const result = await pool.query(
      'SELECT full_name FROM users WHERE email = $1',
      [email]
    );
    res.json({ full_name: result.rows[0]?.full_name || 'User' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// Verify OTP
app.post('/api/auth/verify-otp', async (req, res) => {
  const { email, code } = req.body;
  
  try {
    const result = await pool.query(
      'SELECT otp, expires_at FROM otp_store WHERE email = $1',
      [email]
    );
    
    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'No OTP found' });
    }
    
    const stored = result.rows[0];
    const now = new Date();
    const expiresAt = new Date(stored.expires_at);
    
    if (now > expiresAt) {
      return res.status(400).json({ error: 'OTP has expired' });
    }
    
    if (stored.otp !== code) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }
    
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to verify OTP' });
  }
});

// ============ WISHLIST ROUTES ============

app.get('/api/wishlist', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT h.* 
       FROM wishlist w
       JOIN hostels h ON w.hostel_id = h.id
       WHERE w.user_id = $1
       ORDER BY w.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching wishlist:', err);
    res.status(500).json({ error: 'Failed to fetch wishlist' });
  }
});

app.get('/api/wishlist/check/:hostelId', authenticate, async (req, res) => {
  const { hostelId } = req.params;
  try {
    const result = await pool.query(
      'SELECT id FROM wishlist WHERE user_id = $1 AND hostel_id = $2',
      [req.user.id, hostelId]
    );
    res.json({ isWishlisted: result.rows.length > 0 });
  } catch (err) {
    console.error('Error checking wishlist:', err);
    res.status(500).json({ error: 'Failed to check wishlist' });
  }
});

app.post('/api/wishlist/toggle', authenticate, async (req, res) => {
  const { hostelId } = req.body;
  
  if (!hostelId) {
    return res.status(400).json({ error: 'Hostel ID is required' });
  }

  try {
    const check = await pool.query(
      'SELECT id FROM wishlist WHERE user_id = $1 AND hostel_id = $2',
      [req.user.id, hostelId]
    );

    if (check.rows.length > 0) {
      await pool.query(
        'DELETE FROM wishlist WHERE user_id = $1 AND hostel_id = $2',
        [req.user.id, hostelId]
      );
      return res.json({ isWishlisted: false, message: 'Removed from wishlist' });
    } else {
      await pool.query(
        'INSERT INTO wishlist (user_id, hostel_id) VALUES ($1, $2)',
        [req.user.id, hostelId]
      );
      return res.json({ isWishlisted: true, message: 'Added to wishlist' });
    }
  } catch (err) {
    console.error('Error toggling wishlist:', err);
    res.status(500).json({ error: 'Failed to toggle wishlist' });
  }
});

app.post('/api/wishlist/remove', authenticate, async (req, res) => {
  const { hostelId } = req.body;
  
  try {
    await pool.query(
      'DELETE FROM wishlist WHERE user_id = $1 AND hostel_id = $2',
      [req.user.id, hostelId]
    );
    res.json({ message: 'Removed from wishlist' });
  } catch (err) {
    console.error('Error removing from wishlist:', err);
    res.status(500).json({ error: 'Failed to remove from wishlist' });
  }
});

// ============ SOCKET.IO CHAT ============

const onlineUsers = new Map();
const supportUsers = new Map();

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('user-join', (userId) => {
    if (userId) {
      const id = parseInt(userId);
      if (!isNaN(id)) {
        onlineUsers.set(id, socket.id);
        io.emit('online-users', Array.from(onlineUsers.keys()));
        console.log('User', id, 'is online');
      }
    }
  });

  socket.on('support-join', (userId) => {
    if (userId) {
      supportUsers.set(userId, socket.id);
      io.emit('support-online-status', true);
      console.log('Support user', userId, 'joined');
    }
  });

  socket.on('send-support-message', async (data) => {
    const { senderId, senderName, message, isSupport } = data;
    
    console.log('Support message from', senderName, ':', message);

    try {
      await pool.query(
        `INSERT INTO support_messages (user_id, sender_name, message, is_support, created_at)
         VALUES ($1, $2, $3, $4, NOW())`,
        [senderId === 'guest' ? null : parseInt(senderId), senderName, message, isSupport || false]
      );
    } catch (err) {
      console.error('Error saving support message:', err);
    }

    io.emit('receive-support-message', {
      senderId,
      senderName,
      message,
      isSupport: isSupport || false,
      timestamp: new Date().toISOString()
    });
  });

  socket.on('support-typing', (data) => {
    const { senderName, isSupport } = data;
    io.emit('support-typing', { senderName, isSupport });
  });

  socket.on('support-stopped-typing', () => {
    io.emit('support-stopped-typing');
  });

  socket.on('send-message', async (data) => {
    const { senderId, receiverId, message, senderName } = data;
    
    if (!senderId || !receiverId || !message) {
      console.log('Missing fields');
      return;
    }

    const sender = parseInt(senderId);
    const receiver = parseInt(receiverId);
    
    if (isNaN(sender) || isNaN(receiver)) {
      console.log('Invalid IDs');
      return;
    }

    try {
      await pool.query(
        `INSERT INTO messages (sender_id, receiver_id, message, created_at)
         VALUES ($1, $2, $3, NOW())`,
        [sender, receiver, message]
      );
    } catch (err) {
      console.error('Error saving message:', err);
    }
    
    const receiverSocketId = onlineUsers.get(receiver);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('receive-message', {
        senderId: sender,
        senderName,
        message,
        timestamp: new Date().toISOString()
      });
    }
  });

  socket.on('typing', (data) => {
    const { receiverId, senderName } = data;
    if (receiverId) {
      const receiver = parseInt(receiverId);
      if (!isNaN(receiver)) {
        const receiverSocketId = onlineUsers.get(receiver);
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('user-typing', { senderName });
        }
      }
    }
  });

  socket.on('stop-typing', (data) => {
    const { receiverId } = data;
    if (receiverId) {
      const receiver = parseInt(receiverId);
      if (!isNaN(receiver)) {
        const receiverSocketId = onlineUsers.get(receiver);
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('user-stopped-typing');
        }
      }
    }
  });

  socket.on('get-chat-history', async (data) => {
    const { userId, otherUserId } = data;
    if (!userId || !otherUserId) return;
    
    const user = parseInt(userId);
    const other = parseInt(otherUserId);
    
    if (isNaN(user) || isNaN(other)) return;

    try {
      const result = await pool.query(
        `SELECT * FROM messages 
         WHERE (sender_id = $1 AND receiver_id = $2) 
            OR (sender_id = $2 AND receiver_id = $1)
         ORDER BY created_at ASC
         LIMIT 100`,
        [user, other]
      );
      socket.emit('chat-history', result.rows);
    } catch (err) {
      console.error('Error fetching chat history:', err);
    }
  });

  socket.on('disconnect', () => {
    for (const [userId, socketId] of onlineUsers.entries()) {
      if (socketId === socket.id) {
        onlineUsers.delete(userId);
        io.emit('online-users', Array.from(onlineUsers.keys()));
        break;
      }
    }
    
    for (const [userId, socketId] of supportUsers.entries()) {
      if (socketId === socket.id) {
        supportUsers.delete(userId);
        io.emit('support-online-status', supportUsers.size > 0);
        break;
      }
    }
    console.log('User disconnected');
  });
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
  console.log(`Admin booking management enabled`);
  console.log(`Image upload enabled`);
  console.log(`Chat enabled`);
  console.log(`SMS notifications enabled (MNotify)`);
  console.log(`✅ Owner info endpoints enabled`);
});