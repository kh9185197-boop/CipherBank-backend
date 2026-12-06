require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");
const { makeAccountNumber } = require("./utils/helpers");

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const email = process.env.ADMIN_EMAIL.toLowerCase();
  const existing = await User.findOne({ email });

  if (existing) {
    console.log("Admin already exists");
  } else {
    await User.create({
      firstName: "Admin",
      lastName: "CipherBank",
      username: "admin",
      email,
      password: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12),
      accountNumber: await makeAccountNumber(),
      balance: 0,
      role: "admin",
    });
    console.log("Admin created: " + email);
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.log(err);
  process.exit(1);
});
