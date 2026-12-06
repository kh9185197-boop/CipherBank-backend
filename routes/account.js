const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const User = require("../models/User");
const Transaction = require("../models/Transaction");
const Notification = require("../models/Notification");
const { protect } = require("../middleware/auth");
const { sendMail, esc } = require("../utils/mailer");
const { fullName, makeReference, naira } = require("../utils/helpers");

const router = express.Router();

router.use(protect);

const transferLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  message: { message: "Too many transfers, slow down" },
});

const parseAmount = (value) => {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const amount = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000) return null;
  return amount;
};

router.get("/lookup/:accountNumber", async (req, res) => {
  const { accountNumber } = req.params;

  if (!/^\d{10}$/.test(accountNumber)) {
    return res.status(400).json({ message: "Account number must be 10 digits" });
  }

  const receiver = await User.findOne({ accountNumber, role: "user" });
  if (!receiver) {
    return res.status(404).json({ message: "Account not found" });
  }
  if (receiver._id.equals(req.user._id)) {
    return res.status(400).json({ message: "You cannot send money to yourself" });
  }

  res.json({
    name: fullName(receiver),
    firstName: receiver.firstName,
    lastName: receiver.lastName,
    username: receiver.username,
    avatar: receiver.avatar,
    accountNumber,
  });
});

router.post("/transfer", transferLimiter, async (req, res) => {
  const { accountNumber, amount: rawAmount, narration, pin } = req.body || {};
  const amount = parseAmount(rawAmount);

  if (!amount) {
    return res.status(400).json({ message: "Amount must be between ₦1 and ₦1,000,000" });
  }
  if (typeof accountNumber !== "string" || !/^\d{10}$/.test(accountNumber)) {
    return res.status(400).json({ message: "Enter a valid 10 digit account number" });
  }
  if (narration !== undefined && (typeof narration !== "string" || narration.length > 100)) {
    return res.status(400).json({ message: "Narration must be 100 characters or less" });
  }
  if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) {
    return res.status(400).json({ message: "Enter your 4 digit transaction PIN" });
  }

  const me = await User.findById(req.user._id).select("+pin");
  if (!me.hasPin) {
    return res.status(400).json({ message: "Set your transaction PIN in your profile first" });
  }
  if (me.pinLockedUntil && me.pinLockedUntil > new Date()) {
    const mins = Math.ceil((me.pinLockedUntil - new Date()) / 60000);
    return res.status(403).json({ message: "Too many wrong PINs. Try again in " + mins + " minute(s)" });
  }
  if (!(await bcrypt.compare(pin, me.pin))) {
    me.pinAttempts = (me.pinAttempts || 0) + 1;
    if (me.pinAttempts >= 5) {
      me.pinLockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      me.pinAttempts = 0;
    }
    await me.save();
    return res.status(403).json({ message: "Incorrect PIN" });
  }
  if (me.pinAttempts > 0 || me.pinLockedUntil) {
    me.pinAttempts = 0;
    me.pinLockedUntil = undefined;
    await me.save();
  }

  const receiver = await User.findOne({ accountNumber, role: "user" });
  if (!receiver) {
    return res.status(404).json({ message: "Account not found" });
  }
  if (receiver._id.equals(me._id)) {
    return res.status(400).json({ message: "You cannot send money to yourself" });
  }

  const sender = await User.findOneAndUpdate(
    { _id: me._id, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
    { new: true }
  );
  if (!sender) {
    return res.status(400).json({ message: "Insufficient funds" });
  }

  let receiverAfter;
  try {
    receiverAfter = await User.findByIdAndUpdate(receiver._id, { $inc: { balance: amount } }, { new: true });
  } catch (err) {
    await User.findByIdAndUpdate(me._id, { $inc: { balance: amount } });
    throw err;
  }

  const reference = makeReference();
  const note = (narration || "").trim();

  await Transaction.create({
    reference,
    type: "transfer",
    amount,
    narration: note,
    from: sender._id,
    to: receiver._id,
    fromBalance: sender.balance,
    toBalance: receiverAfter.balance,
  });

  await Notification.create([
    {
      user: receiver._id,
      kind: "credit",
      title: "Credit Alert",
      message: naira(amount) + " received from " + fullName(sender) + (note ? " - " + note : ""),
    },
    {
      user: sender._id,
      kind: "debit",
      title: "Debit Alert",
      message: naira(amount) + " sent to " + fullName(receiver) + (note ? " - " + note : ""),
    },
  ]);

  sendMail(
    receiver.email,
    "Credit Alert: " + naira(amount),
    "<h3>Credit Alert</h3><p>" + naira(amount) + " was sent to your account by " + esc(fullName(sender)) +
      ".</p><p>Narration: " + esc(note || "-") + "</p><p>Reference: " + reference + "</p>"
  );
  sendMail(
    sender.email,
    "Debit Alert: " + naira(amount),
    "<h3>Debit Alert</h3><p>" + naira(amount) + " was sent to " + esc(fullName(receiver)) +
      ".</p><p>Narration: " + esc(note || "-") + "</p><p>Reference: " + reference + "</p>"
  );

  res.json({ balance: sender.balance, reference, receiverName: fullName(receiver) });
});

router.get("/transactions", async (req, res) => {
  const list = await Transaction.find({ $or: [{ from: req.user._id }, { to: req.user._id }] })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("from to", "firstName lastName accountNumber");

  const me = String(req.user._id);

  res.json(
    list.map((t) => {
      const debit = t.from && String(t.from._id) === me;
      const other = debit ? t.to : t.from;
      return {
        id: t._id,
        reference: t.reference,
        type: t.type,
        kind: debit ? "debit" : "credit",
        amount: t.amount,
        narration: t.narration,
        counterparty: other ? { name: fullName(other), accountNumber: other.accountNumber } : null,
        balanceAfter: debit ? t.fromBalance : t.toBalance,
        createdAt: t.createdAt,
      };
    })
  );
});

router.get("/notifications", async (req, res) => {
  const items = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30);
  const unread = await Notification.countDocuments({ user: req.user._id, read: false });
  res.json({ items, unread });
});

router.post("/notifications/read", async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
});

module.exports = router;
