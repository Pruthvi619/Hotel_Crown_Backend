import express from "express";
import pg from "pg";
import cors from "cors";
import dotenv from "dotenv";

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
