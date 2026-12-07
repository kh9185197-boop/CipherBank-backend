const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    accountNumber: { type: String, unique: true },
    balance: { type: Number, default: 5000 },
    savingsBalance: { type: Number, default: 0 },
    beneficiaries: [{
      name: { type: String, required: true },
      accountNumber: { type: String, required: true },
      nickname: { type: String, default: "" },
    }],
    pin: { type: String, select: false },
    hasPin: { type: Boolean, default: false },
    pinAttempts: { type: Number, default: 0 },
    pinLockedUntil: { type: Date },
    avatar: { type: String, default: "" },
    role: { type: String, enum: ["user", "admin"], default: "user" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
