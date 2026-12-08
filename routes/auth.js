const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const User = require("../models/User");
const Transaction = require("../models/Transaction");
const Notification = require("../models/Notification");
const { protect } = require("../middleware/auth");
const { sendMail, esc } = require("../utils/mailer");
const { makeReference, makeAccountNumber, naira, userData } = require("../utils/helpers");

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: { message: "Too many failed attempts, try again in 15 minutes" },
});

const profileLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  skipSuccessfulRequests: true,
  message: { message: "Too many failed attempts, try again later" },
});

const nameRegex = /^[A-Za-z][A-Za-z' -]{1,29}$/;
const usernameRegex = /^(?=.*[a-z])[a-z0-9_.-]{3,20}$/;
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;
const pinRegex = /^\d{4}$/;
const weakPins = ["0123", "1234", "2345", "3456", "4567", "5678", "6789", "3210", "4321", "5432", "6543", "7654", "8765", "9876"];
const isWeakPin = (pin) => /^(\d)\1{3}$/.test(pin) || weakPins.includes(pin);
const avatarRegex = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const makeToken = (user) =>
  jwt.sign({ id: user._id }, process.env.JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });

router.post("/register", authLimiter, async (req, res) => {
  const { firstName, lastName, username, email, password, confirmPassword, pin, confirmPin, avatar } = req.body || {};

  if (typeof firstName !== "string" || !nameRegex.test(firstName.trim())) {
    return res.status(400).json({ message: "First name must be letters only" });
  }
  if (typeof lastName !== "string" || !nameRegex.test(lastName.trim())) {
    return res.status(400).json({ message: "Last name must be letters only" });
  }
  if (typeof username !== "string" || !usernameRegex.test(username.toLowerCase())) {
    return res.status(400).json({ message: "Username needs 3 to 20 characters with at least one letter. Numbers and _ . - are allowed" });
  }
  if (typeof email !== "string" || !emailRegex.test(email)) {
    return res.status(400).json({ message: "Enter a valid email" });
  }
  if (typeof password !== "string" || !passwordRegex.test(password)) {
    return res.status(400).json({
      message: "Password needs 8+ characters with uppercase, lowercase, a number and a symbol",
    });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }
  if (typeof pin !== "string" || !pinRegex.test(pin)) {
    return res.status(400).json({ message: "Transaction PIN must be exactly 4 digits" });
  }
  if (isWeakPin(pin)) {
    return res.status(400).json({ message: "PIN is too easy to guess, choose another" });
  }
  if (pin !== confirmPin) {
    return res.status(400).json({ message: "PINs do not match" });
  }
  if (avatar && (typeof avatar !== "string" || avatar.length > 150000 || !avatarRegex.test(avatar))) {
    return res.status(400).json({ message: "Invalid profile picture" });
  }

  const taken = await User.findOne({
    $or: [{ email: email.toLowerCase() }, { username: username.toLowerCase() }],
  });
  if (taken) {
    return res.status(409).json({ message: "Email or username already taken" });
  }

  try {
    const user = await User.create({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      username,
      email,
      password: await bcrypt.hash(password, 12),
      pin: await bcrypt.hash(pin, 10),
      hasPin: true,
      accountNumber: await makeAccountNumber(),
      avatar: avatar || "",
    });

    await Transaction.create({
      reference: makeReference(),
      type: "bonus",
      amount: 5000,
      narration: "Welcome bonus",
      to: user._id,
      toBalance: user.balance,
    });
    await Notification.create({
      user: user._id,
      kind: "credit",
      title: "Welcome to CipherBank",
      message: naira(5000) + " welcome bonus has been credited to your account.",
    });

    const appUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
    const welcomeName = esc(user.firstName);
    const accountNumber = esc(user.accountNumber);
    const welcomeEmail = `
      <!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Welcome to CipherBank</title>
        </head>
        <body style="margin:0;padding:0;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#18233b;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f3f6fb;padding:32px 12px;">
            <tr>
              <td align="center">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;">
                  <tr>
                    <td style="background:#101b3f;padding:30px 36px;text-align:left;">
                      <div style="font-size:25px;line-height:1.2;font-weight:700;letter-spacing:.2px;color:#ffffff;">CipherBank</div>
                      <div style="margin-top:7px;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#c9d7ff;">Banking made simpler</div>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:38px 36px 18px;">
                      <div style="display:inline-block;padding:7px 12px;border-radius:20px;background:#eaf1ff;color:#2456c6;font-size:12px;font-weight:700;letter-spacing:.5px;">ACCOUNT OPENED SUCCESSFULLY</div>
                      <h1 style="margin:20px 0 12px;font-size:28px;line-height:1.25;color:#101b3f;">Welcome to CipherBank, ${welcomeName}.</h1>
                      <p style="margin:0;font-size:15px;line-height:1.7;color:#58657d;">Your account is ready. We're pleased to welcome you and look forward to making your everyday banking simpler.</p>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:10px 36px 24px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f5f8ff;border:1px solid #e2eaff;border-radius:14px;">
                        <tr>
                          <td style="padding:20px 22px;">
                            <div style="font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#63718c;">Welcome bonus credited</div>
                            <div style="margin-top:8px;font-size:30px;font-weight:700;color:#1857cf;">${naira(5000)}</div>
                            <div style="margin-top:5px;font-size:13px;line-height:1.5;color:#63718c;">This welcome bonus has been added to your CipherBank balance.</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:0 36px 26px;">
                      <div style="font-size:13px;font-weight:700;color:#63718c;text-transform:uppercase;letter-spacing:.8px;">Your account details</div>
                      <div style="margin-top:10px;padding:16px 18px;border:1px solid #e8edf5;border-radius:12px;">
                        <div style="font-size:12px;color:#78849a;">CipherBank account number</div>
                        <div style="margin-top:6px;font-size:21px;font-weight:700;letter-spacing:1.2px;color:#101b3f;">${accountNumber}</div>
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:0 36px 34px;">
                      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#58657d;">You can now sign in, review your account and transfer money to other CipherBank customers.</p>
                      <a href="${appUrl}" style="display:inline-block;padding:14px 24px;border-radius:9px;background:#2563eb;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">Sign in to CipherBank</a>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:22px 36px;background:#f8faff;border-top:1px solid #edf1f7;">
                      <p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#69758b;"><strong style="color:#34415b;">Keep your account safe.</strong> CipherBank will never ask you to share your password or transaction PIN by email. Keep these details private.</p>
                      <p style="margin:12px 0 0;font-size:11px;line-height:1.6;color:#9aa4b5;">This is an automated account notification. Please do not reply directly to this email.</p>
                      <p style="margin:12px 0 0;font-size:12px;color:#8792a6;">&copy; ${new Date().getFullYear()} CipherBank. All rights reserved.</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </body>
      </html>`;

    sendMail(user.email, "Welcome to CipherBank — your account is ready", welcomeEmail);

    res.status(201).json({ token: makeToken(user), user: userData(user) });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Email or username already taken" });
    }
    throw err;
  }
});

router.post("/login", authLimiter, async (req, res) => {
  const { identifier, password } = req.body || {};

  if (typeof identifier !== "string" || typeof password !== "string") {
    return res.status(400).json({ message: "Username or email and password required" });
  }

  const id = identifier.trim().toLowerCase();
  const user = await User.findOne({ $or: [{ email: id }, { username: id }] }).select("+password");
  const valid = user && (await bcrypt.compare(password, user.password));

  if (!valid) {
    return res.status(401).json({ message: "Invalid username/email or password" });
  }

  res.json({ token: makeToken(user), user: userData(user) });
});


router.post("/forgot-password", authLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!emailRegex.test(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }

  const user = await User.findOne({ email });
  // Always return the same response so the endpoint does not reveal registered emails.
  const responseMessage = "If an account exists for that email, a password reset link has been sent.";
  if (user) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    user.passwordResetTokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const appUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
    const resetUrl = appUrl + "/reset-password?token=" + rawToken;
    await sendMail(
      user.email,
      "Reset your CipherBank password",
      "<h2>Password reset request</h2>" +
        "<p>Hello " + esc(user.firstName) + ", we received a request to reset your CipherBank password.</p>" +
        '<p><a href="' + resetUrl + '">Reset your password</a></p>' +
        "<p>This link expires in 15 minutes. If you did not request this, you can ignore this email.</p>"
    );
  }
  res.json({ message: responseMessage });
});

router.post("/reset-password", authLimiter, async (req, res) => {
  const { token, password, confirmPassword } = req.body || {};
  if (typeof token !== "string" || token.length !== 64 || !/^[a-f0-9]+$/i.test(token)) {
    return res.status(400).json({ message: "This password reset link is invalid or has expired" });
  }
  if (typeof password !== "string" || !passwordRegex.test(password)) {
    return res.status(400).json({ message: "Password needs 8+ characters with uppercase, lowercase, a number and a symbol" });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select("+password +passwordResetTokenHash +passwordResetExpiresAt");

  if (!user) {
    return res.status(400).json({ message: "This password reset link is invalid or has expired. Request a new one." });
  }

  user.password = await bcrypt.hash(password, 12);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();

  sendMail(
    user.email,
    "Your CipherBank password was reset",
    "<p>Hi " + esc(user.firstName) + ", your CipherBank password has been reset successfully. If this was not you, contact support immediately.</p>"
  );
  res.json({ message: "Password reset successfully. You can now log in." });
});

router.get("/me", protect, (req, res) => {
  res.json(userData(req.user));
});

router.put("/profile", protect, profileLimiter, async (req, res) => {
  const { firstName, lastName, username, email, avatar, password } = req.body || {};

  if (typeof firstName !== "string" || !nameRegex.test(firstName.trim())) {
    return res.status(400).json({ message: "First name must be letters only" });
  }
  if (typeof lastName !== "string" || !nameRegex.test(lastName.trim())) {
    return res.status(400).json({ message: "Last name must be letters only" });
  }
  if (typeof username !== "string" || !usernameRegex.test(username.toLowerCase())) {
    return res.status(400).json({ message: "Username needs 3 to 20 characters with at least one letter. Numbers and _ . - are allowed" });
  }
  if (typeof email !== "string" || !emailRegex.test(email)) {
    return res.status(400).json({ message: "Enter a valid email" });
  }
  if (
    avatar !== undefined &&
    avatar !== "" &&
    (typeof avatar !== "string" || avatar.length > 150000 || !avatarRegex.test(avatar))
  ) {
    return res.status(400).json({ message: "Invalid profile picture" });
  }

  const user = await User.findById(req.user._id).select("+password");
  const newEmail = email.toLowerCase();
  const newUsername = username.toLowerCase();

  if (newEmail !== user.email) {
    if (typeof password !== "string" || !(await bcrypt.compare(password, user.password))) {
      return res.status(403).json({ message: "Enter your current password to change your email" });
    }
  }

  const taken = await User.findOne({
    _id: { $ne: user._id },
    $or: [{ email: newEmail }, { username: newUsername }],
  });
  if (taken) {
    return res.status(409).json({ message: "Email or username already taken" });
  }

  user.firstName = firstName.trim();
  user.lastName = lastName.trim();
  user.username = newUsername;
  user.email = newEmail;
  if (avatar !== undefined) user.avatar = avatar;

  try {
    await user.save();
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Email or username already taken" });
    }
    throw err;
  }

  res.json(userData(user));
});

router.put("/password", protect, profileLimiter, async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};

  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return res.status(400).json({ message: "Fill in all password fields" });
  }
  if (!passwordRegex.test(newPassword)) {
    return res.status(400).json({
      message: "Password needs 8+ characters with uppercase, lowercase, a number and a symbol",
    });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }

  const user = await User.findById(req.user._id).select("+password");

  if (!(await bcrypt.compare(currentPassword, user.password))) {
    return res.status(403).json({ message: "Current password is incorrect" });
  }
  if (await bcrypt.compare(newPassword, user.password)) {
    return res.status(400).json({ message: "New password must be different from the current one" });
  }

  user.password = await bcrypt.hash(newPassword, 12);
  await user.save();

  sendMail(
    user.email,
    "Your CipherBank password was changed",
    "<p>Hi " + esc(user.firstName) + ", your CipherBank password was just changed. If this was not you, contact support immediately.</p>"
  );

  res.json({ message: "Password updated" });
});

router.put("/pin", protect, profileLimiter, async (req, res) => {
  const { password, pin, confirmPin } = req.body || {};

  if (typeof password !== "string") {
    return res.status(400).json({ message: "Enter your login password" });
  }
  if (typeof pin !== "string" || !pinRegex.test(pin)) {
    return res.status(400).json({ message: "Transaction PIN must be exactly 4 digits" });
  }
  if (isWeakPin(pin)) {
    return res.status(400).json({ message: "PIN is too easy to guess, choose another" });
  }
  if (pin !== confirmPin) {
    return res.status(400).json({ message: "PINs do not match" });
  }

  const user = await User.findById(req.user._id).select("+password");
  if (!(await bcrypt.compare(password, user.password))) {
    return res.status(403).json({ message: "Login password is incorrect" });
  }

  user.pin = await bcrypt.hash(pin, 10);
  user.hasPin = true;
  user.pinAttempts = 0;
  user.pinLockedUntil = undefined;
  await user.save();

  sendMail(
    user.email,
    "Your CipherBank transaction PIN was changed",
    "<p>Hi " + esc(user.firstName) + ", your transaction PIN was just changed. If this was not you, contact support immediately.</p>"
  );

  res.json(userData(user));
});

module.exports = router;
