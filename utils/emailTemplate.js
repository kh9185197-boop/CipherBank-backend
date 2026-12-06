const { esc } = require("./mailer");
const { naira } = require("./helpers");

const welcomeEmail = (user) => {
  const url = esc(process.env.CLIENT_URL || "http://localhost:5173");

  return `
<div style="background:#f1f5f9;padding:30px 12px;font-family:Arial,Helvetica,sans-serif;">
  <table align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="background:#0b1220;padding:24px 30px;">
        <table cellpadding="0" cellspacing="0">
          <tr>
            <td width="44" height="44" style="background:#3b82f6;color:#ffffff;font-size:18px;font-weight:bold;text-align:center;border-radius:10px;">CB</td>
            <td style="padding-left:12px;color:#ffffff;font-size:24px;font-weight:bold;">CipherBank</td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:34px 30px 10px;">
        <h1 style="margin:0 0 12px;font-size:26px;color:#0f172a;">Welcome to CipherBank, ${esc(user.firstName)}</h1>
        <p style="margin:0;font-size:16px;line-height:1.6;color:#475569;">
          Your account is ready. We have added a welcome bonus of <b style="color:#16a34a;">${naira(5000)}</b> to your balance, so you can start sending money to other CipherBank users right away.
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:20px 30px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          <tr>
            <td style="padding:14px 18px;font-size:14px;color:#64748b;">Full name</td>
            <td align="right" style="padding:14px 18px;font-size:14px;font-weight:bold;color:#0f172a;">${esc(user.firstName)} ${esc(user.lastName)}</td>
          </tr>
          <tr>
            <td style="padding:14px 18px;font-size:14px;color:#64748b;border-top:1px solid #e2e8f0;">Username</td>
            <td align="right" style="padding:14px 18px;font-size:14px;font-weight:bold;color:#0f172a;border-top:1px solid #e2e8f0;">${esc(user.username)}</td>
          </tr>
          <tr>
            <td style="padding:14px 18px;font-size:14px;color:#64748b;border-top:1px solid #e2e8f0;">Account number</td>
            <td align="right" style="padding:14px 18px;font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:1px;border-top:1px solid #e2e8f0;">${esc(user.accountNumber)}</td>
          </tr>
          <tr>
            <td style="padding:14px 18px;font-size:14px;color:#64748b;border-top:1px solid #e2e8f0;">Welcome bonus</td>
            <td align="right" style="padding:14px 18px;font-size:14px;font-weight:bold;color:#16a34a;border-top:1px solid #e2e8f0;">${naira(5000)}</td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:10px 30px 0;">
        <h2 style="margin:0 0 14px;font-size:18px;color:#0f172a;">Getting started</h2>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#475569;"><b style="color:#3b82f6;">1.</b> Log in with your username or email and your password.</p>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#475569;"><b style="color:#3b82f6;">2.</b> Share your account number with friends so they can send you money.</p>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#475569;"><b style="color:#3b82f6;">3.</b> To send money, enter the receiver's account number, check their name and photo, then confirm with your 4-digit PIN.</p>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#475569;"><b style="color:#3b82f6;">4.</b> Open your profile to add a photo or change your password and PIN at any time.</p>
      </td>
    </tr>

    <tr>
      <td align="center" style="padding:30px;">
        <a href="${url}/login" style="display:inline-block;background:#3b82f6;color:#ffffff;padding:14px 30px;border-radius:8px;font-size:16px;font-weight:bold;text-decoration:none;">Log in to your account</a>
      </td>
    </tr>

    <tr>
      <td style="padding:0 30px 30px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#fef9c3;border:1px solid #fde68a;border-radius:8px;">
          <tr>
            <td style="padding:16px 18px;font-size:14px;line-height:1.6;color:#713f12;">
              <b>Keep your account safe.</b> Never share your password or transaction PIN with anyone. CipherBank will never ask you for them by email, phone or message.
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td style="background:#f8fafc;padding:22px 30px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;">
        You received this email because an account was created at CipherBank with this address. If this was not you, please ignore this message.<br>
        CipherBank is a school project and does not hold or move real money.<br>
        &copy; 2026 CipherBank
      </td>
    </tr>
  </table>
</div>`;
};

module.exports = { welcomeEmail };