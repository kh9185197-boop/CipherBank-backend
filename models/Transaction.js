const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema(
  {
    reference: { type: String, unique: true },
    type: { type: String, enum: ["transfer", "bonus", "deposit", "withdrawal", "airtime", "data", "bill", "savings"], required: true },
    amount: { type: Number, required: true },
    narration: { type: String, default: "" },
    from: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    fromBalance: Number,
    toBalance: Number,
  },
  { timestamps: true }
);

module.exports = mongoose.model("Transaction", transactionSchema);
