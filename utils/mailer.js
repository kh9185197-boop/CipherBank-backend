const nodemailer = require("nodemailer");

const transporter = process.env.SMTP_USER
  ? nodemailer.createTransport({
      service: "gmail",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

const esc = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const sendMail = async (to, subject, html) => {
  if (!transporter) {
    console.log("Email not set up. Would send to " + to + ": " + subject);
    return;
  }
  try {
    await transporter.sendMail({ from: '"CipherBank" <' + process.env.SMTP_USER + ">", to, subject, html });
  } catch (err) {
    console.log("Email failed: " + err.message);
  }
};

module.exports = { sendMail, esc };
