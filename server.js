import express from "express";
import bodyParser from "body-parser";
import cors from "cors";
import dotenv from "dotenv";
import { Client } from "pg";
import { PublicKey, Connection } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";

dotenv.config();

const app = express();
app.use(bodyParser.json());
app.use(cors());

const db = new Client({
connectionString: process.env.DATABASE_URL,
});
db.connect();

const connection = new Connection(process.env.SOLANA_RPC, "confirmed");

// ✨ Generate a nonce for signature verification
app.get("/nonce/:wallet", async (req, res) => {
const wallet = req.params.wallet;
const nonce = crypto.randomUUID();

await db.query(
`INSERT INTO nonces(wallet_address, nonce)
VALUES($1, $2)
ON CONFLICT(wallet_address) DO UPDATE SET nonce = $2`,
[wallet, nonce]
);

res.json({ nonce });
});

// ✅ Verify wallet signature
app.post("/verify-wallet", async (req, res) => {
const { wallet, signature } = req.body;
const stored = await db.query(`SELECT nonce FROM nonces WHERE wallet_address=$1`, [wallet]);

if (stored.rowCount === 0) return res.status(400).json({ error: "No nonce" });

const nonce = stored.rows[0].nonce;
const message = new TextEncoder().encode(nonce);
const sig = bs58.decode(signature);
const pubKey = new PublicKey(wallet);

const valid = nacl.sign.detached.verify(message, sig, pubKey.toBytes());
if (!valid) return res.status(400).json({ error: "Invalid signature" });

res.json({ success: true });
});

// 📍 Save location
app.post("/share-location", async (req, res) => {
const { wallet, lat, lon } = req.body;

await db.query(
`INSERT INTO users(wallet_address, lat, lon, consent, last_seen)
VALUES($1, $2, $3, true, NOW())
ON CONFLICT(wallet_address) DO UPDATE
SET lat=$2, lon=$3, consent=true, last_seen=NOW()`,
[wallet, lat, lon]
);

res.json({ success: true });
});

// 🌍 Get all verified holder locations
app.get("/map-data", async (req, res) => {
const result = await db.query(
`SELECT wallet_address, lat, lon FROM users WHERE consent=true AND lat IS NOT NULL AND lon IS NOT NULL`
);
res.json(result.rows);
});

// Start server
app.listen(process.env.PORT, () => {
console.log("✅ Backend running on port " + process.env.PORT);
});