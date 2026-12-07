const crypto = require("crypto");
const User = require("../models/User");

const fullName = (user) => user.firstName + " " + user.lastName;

const makeReference = () => "CB" + Date.now() + crypto.randomInt(1000, 9999);

const naira = (n) =>
  "₦" + Number(n).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const makeAccountNumber = async () => {
  while (true) {
    const number = String(crypto.randomInt(1000000000, 9999999999));
    const exists = await User.findOne({ accountNumber: number });
    if (!exists) return number;
  }
};

const userData = (user) => ({
  id: user._id,
  firstName: user.firstName,
  lastName: user.lastName,
  name: fullName(user),
  username: user.username,
  email: user.email,
  accountNumber: user.accountNumber,
  balance: user.balance,
  savingsBalance: user.savingsBalance || 0,
  beneficiaries: user.beneficiaries || [],
  avatar: user.avatar,
  hasPin: !!user.hasPin,
  role: user.role,
  createdAt: user.createdAt,
});

module.exports = { fullName, makeReference, naira, makeAccountNumber, userData };
