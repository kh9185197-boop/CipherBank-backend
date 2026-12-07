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


// Demo-only banking operations for the CipherBank school project.
// These do not connect to payment networks or real financial institutions.
const requirePin = async (userId, pin) => {
  if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) return { error: "Enter your 4-digit transaction PIN" };
  const user = await User.findById(userId).select("+pin");
  if (!user || !user.hasPin || !user.pin) return { error: "Set your transaction PIN in your profile first" };
  if (user.pinLockedUntil && user.pinLockedUntil > new Date()) return { error: "Your transaction PIN is temporarily locked" };
  if (!(await bcrypt.compare(pin, user.pin))) {
    user.pinAttempts = (user.pinAttempts || 0) + 1;
    if (user.pinAttempts >= 5) { user.pinLockedUntil = new Date(Date.now() + 15 * 60 * 1000); user.pinAttempts = 0; }
    await user.save();
    return { error: "Incorrect transaction PIN" };
  }
  user.pinAttempts = 0;
  user.pinLockedUntil = undefined;
  await user.save();
  return { user };
};

const recordOwnTransaction = async ({ user, type, amount, narration, balance, kind = "debit" }) => {
  const reference = makeReference();
  await Transaction.create({
    reference, type, amount, narration: String(narration || "").slice(0, 100),
    from: kind === "debit" ? user._id : undefined,
    to: kind === "credit" ? user._id : undefined,
    fromBalance: kind === "debit" ? balance : undefined,
    toBalance: kind === "credit" ? balance : undefined,
  });
  await Notification.create({
    user: user._id,
    kind,
    title: type === "deposit" ? "Deposit successful" : type === "withdrawal" ? "Withdrawal successful" : "Payment successful",
    message: `${naira(amount)} ${kind === "credit" ? "credited to" : "debited from"} your CipherBank account. Reference: ${reference}`,
  });
  return reference;
};

router.get("/beneficiaries", async (req, res) => {
  const user = await User.findById(req.user._id).select("beneficiaries");
  res.json(user.beneficiaries || []);
});

router.post("/beneficiaries", async (req, res) => {
  const accountNumber = String(req.body?.accountNumber || "");
  const nickname = String(req.body?.nickname || "").trim().slice(0, 30);
  if (!/^\d{10}$/.test(accountNumber)) return res.status(400).json({ message: "Enter a valid 10-digit account number" });
  if (accountNumber === req.user.accountNumber) return res.status(400).json({ message: "You cannot add your own account" });
  const target = await User.findOne({ accountNumber, role: "user" });
  if (!target) return res.status(404).json({ message: "CipherBank account not found" });
  const user = await User.findById(req.user._id);
  if (user.beneficiaries.some((b) => b.accountNumber === accountNumber)) return res.status(409).json({ message: "Beneficiary already saved" });
  user.beneficiaries.push({ name: fullName(target), accountNumber, nickname });
  await user.save();
  res.status(201).json(user.beneficiaries);
});

router.delete("/beneficiaries/:accountNumber", async (req, res) => {
  const user = await User.findById(req.user._id);
  user.beneficiaries = user.beneficiaries.filter((b) => b.accountNumber !== req.params.accountNumber);
  await user.save();
  res.json(user.beneficiaries);
});

router.post("/deposit", async (req, res) => {
  const amount = parseAmount(req.body?.amount);
  if (!amount || amount > 100000) return res.status(400).json({ message: "Demo deposit must be between ₦1 and ₦100,000" });
  const user = await User.findByIdAndUpdate(req.user._id, { $inc: { balance: amount } }, { new: true });
  const reference = await recordOwnTransaction({ user, type: "deposit", amount, narration: "Demo wallet funding", balance: user.balance, kind: "credit" });
  res.json({ balance: user.balance, reference, message: "Demo deposit completed" });
});

router.post("/withdraw", async (req, res) => {
  const amount = parseAmount(req.body?.amount);
  if (!amount) return res.status(400).json({ message: "Enter a valid withdrawal amount" });
  const checked = await requirePin(req.user._id, req.body?.pin);
  if (checked.error) return res.status(403).json({ message: checked.error });
  const user = await User.findOneAndUpdate({ _id: req.user._id, balance: { $gte: amount } }, { $inc: { balance: -amount } }, { new: true });
  if (!user) return res.status(400).json({ message: "Insufficient funds" });
  const reference = await recordOwnTransaction({ user, type: "withdrawal", amount, narration: "Demo cash withdrawal", balance: user.balance });
  res.json({ balance: user.balance, reference, message: "Demo withdrawal completed" });
});

router.post("/payment", async (req, res) => {
  const { category, provider, customer, pin } = req.body || {};
  const amount = parseAmount(req.body?.amount);
  const allowed = ["airtime", "data", "bill"];
  if (!allowed.includes(category)) return res.status(400).json({ message: "Invalid payment category" });
  if (!amount || amount > 100000) return res.status(400).json({ message: "Enter a valid payment amount" });
  if (typeof provider !== "string" || !provider.trim() || typeof customer !== "string" || !customer.trim()) return res.status(400).json({ message: "Enter provider and customer details" });
  const checked = await requirePin(req.user._id, pin);
  if (checked.error) return res.status(403).json({ message: checked.error });
  const user = await User.findOneAndUpdate({ _id: req.user._id, balance: { $gte: amount } }, { $inc: { balance: -amount } }, { new: true });
  if (!user) return res.status(400).json({ message: "Insufficient funds" });
  const reference = await recordOwnTransaction({ user, type: category, amount, narration: `${provider.trim().slice(0, 40)} · ${customer.trim().slice(0, 40)}`, balance: user.balance });
  res.json({ balance: user.balance, reference, message: `${category} demo payment successful` });
});

router.post("/savings", async (req, res) => {
  const amount = parseAmount(req.body?.amount);
  if (!amount) return res.status(400).json({ message: "Enter a valid savings amount" });
  const checked = await requirePin(req.user._id, req.body?.pin);
  if (checked.error) return res.status(403).json({ message: checked.error });
  const user = await User.findOneAndUpdate({ _id: req.user._id, balance: { $gte: amount } }, { $inc: { balance: -amount, savingsBalance: amount } }, { new: true });
  if (!user) return res.status(400).json({ message: "Insufficient available balance" });
  const reference = await recordOwnTransaction({ user, type: "savings", amount, narration: "Moved into savings", balance: user.balance });
  res.json({ balance: user.balance, savingsBalance: user.savingsBalance, reference });
});

router.post("/savings/withdraw", async (req, res) => {
  const amount = parseAmount(req.body?.amount);
  if (!amount) return res.status(400).json({ message: "Enter a valid amount" });
  const checked = await requirePin(req.user._id, req.body?.pin);
  if (checked.error) return res.status(403).json({ message: checked.error });
  const user = await User.findOneAndUpdate({ _id: req.user._id, savingsBalance: { $gte: amount } }, { $inc: { balance: amount, savingsBalance: -amount } }, { new: true });
  if (!user) return res.status(400).json({ message: "Insufficient savings balance" });
  const reference = await recordOwnTransaction({ user, type: "deposit", amount, narration: "Savings withdrawal", balance: user.balance, kind: "credit" });
  res.json({ balance: user.balance, savingsBalance: user.savingsBalance, reference });
});

module.exports = router;
