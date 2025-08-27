import express from "express";
import pg from "pg";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// PostgreSQL connection setup
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || `postgresql://postgres:Pruthvi@2025@localhost:5432/postgres`,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
});

app.use(cors());
app.use(express.json());


// 🔑 Register
app.post("/register", async (req, res) => {
  const { username, email, password } = req.body;

  try {
    // 1. Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // 2. Insert into DB
    await pool.query(
      `INSERT INTO hotelbooking.users (username, email, password_hash)
       VALUES ($1, $2, $3)`,
      [username, email, hashedPassword]
    );

    res.status(201).json({ message: "User registered successfully!" });
  } catch (error) {
    console.error("Registration error:", error);
    res.status(500).json({ error: "User registration failed" });
  }
});

// 🔑 Login
app.post("/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    // 1. Find user by email
    const result = await pool.query(
      `SELECT * FROM hotelbooking.users WHERE email = $1`,
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ error: "Invalid credentials" });
    }

    const user = result.rows[0];

    // 2. Compare password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ error: "Invalid credentials" });
    }

    // 3. Generate JWT token
    const token = jwt.sign(
      { id: user.id, email: user.email },
      "secretKey123", // 🔑 move this to process.env.JWT_SECRET
      { expiresIn: "1h" }
    );

    res.json({ message: "Login successful", token });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Login failed" });
  }
});


// 🔎 Check room availability
app.post("/check-availability", async (req, res) => {
  const { checkin, checkout, roomType } = req.body;

  try {
    const result = await pool.query(
      `
      SELECT * FROM hotelbooking.room
      WHERE r_class = $1
      AND r_no NOT IN (
        SELECT r_no FROM hotelbooking.roombooking
        WHERE NOT ($2 >= checkout OR $3 <= checkin)
      )
      `,
      [roomType, checkin, checkout]
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Error checking room availability:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// 🛎️ Book a room
app.post("/book-room", async (req, res) => {
  const { room_id, customer_name, checkin, checkout } = req.body;

  try {
    // Step 1: Fetch or insert customer
    let customerResult = await pool.query(
      `SELECT c_no FROM hotelbooking.customer WHERE c_name = $1`,
      [customer_name]
    );

    let c_no;
    if (customerResult.rows.length === 0) {
      const insertCustomer = await pool.query(
        `INSERT INTO hotelbooking.customer (c_name) VALUES ($1) RETURNING c_no`,
        [customer_name]
      );
      c_no = insertCustomer.rows[0].c_no;
    } else {
      c_no = customerResult.rows[0].c_no;
    }

    // Step 2: Get room class
    const roomResult = await pool.query(
      `SELECT r_class FROM hotelbooking.room WHERE r_no = $1`,
      [room_id]
    );

    if (roomResult.rows.length === 0) {
      return res.status(400).json({ error: "Invalid room number" });
    }

    const roomClass = roomResult.rows[0].r_class;

    // Step 3: Get price
    const priceResult = await pool.query(
      `SELECT price FROM hotelbooking.rates WHERE r_class = $1`,
      [roomClass]
    );

    if (priceResult.rows.length === 0) {
      return res.status(400).json({ error: "Price not found for room class" });
    }

    const price = priceResult.rows[0].price;

    // Step 4: Insert into booking
    const insertBooking = await pool.query(
      `INSERT INTO hotelbooking.booking (c_no, b_cost, b_outstanding, b_notes)
       VALUES ($1, $2, $2, 'Online booking') RETURNING b_ref`,
      [c_no, price]
    );

    const b_ref = insertBooking.rows[0].b_ref;

    // Step 5: Insert into roombooking
    await pool.query(
      `INSERT INTO hotelbooking.roombooking (r_no, b_ref, checkin, checkout)
       VALUES ($1, $2, $3, $4)`,
      [room_id, b_ref, checkin, checkout]
    );

    res.status(200).json({ message: "Room booked successfully", b_ref, price });
  } catch (error) {
    console.error("Booking error:", error);
    res.status(500).json({ error: "Failed to book room" });
  }
});

// 🏨 Fetch all rooms
app.get("/rooms", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM hotelbooking.room");
    res.json(result.rows);
  } catch (error) {
    console.error("Database query error:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Start the server
app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});
