const express = require("express");
const User = require("../models/User");
const Transaction = require("../models/Transaction");
const { protect, adminOnly } = require("../middleware/auth");
const { fullName } = require("../utils/helpers");

const router = express.Router();

router.use(protect, adminOnly);

router.get("/users", async (req, res) => {
  const users = await User.find().select("-avatar").sort({ createdAt: -1 });
  res.json(users.map((u) => ({
    id: u._id,
    name: fullName(u),
    username: u.username,
    email: u.email,
    accountNumber: u.accountNumber,
    balance: u.balance,
    role: u.role,
    createdAt: u.createdAt,
  })));
});

router.get("/transactions", async (req, res) => {
  const list = await Transaction.find()
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("from to", "firstName lastName");
  res.json(list.map((t) => ({
    id: t._id,
    reference: t.reference,
    type: t.type,
    amount: t.amount,
    from: t.from ? fullName(t.from) : "-",
    to: t.to ? fullName(t.to) : "-",
    createdAt: t.createdAt,
  })));
});

module.exports = router;
