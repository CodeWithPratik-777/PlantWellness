const { createEmailTransporter, env } = require('./emailTransport');

const sendVerificationEmail = async (user, token, adminSignup = false, backendBaseUrl = '') => {

  const backendUrl = String(
    backendBaseUrl || env('BACKEND_URL', env('backend_url', ''))
  ).replace(/\/$/, '');

  if (!backendUrl || !/^https?:\/\//i.test(backendUrl)) {
    throw new Error('Missing or invalid BACKEND_URL environment variable');
  }

  const verificationUrl = `${backendUrl}/api/auth/verify/${encodeURIComponent(token)}`;
  const title = adminSignup ? 'Administrator Account Verification' : 'Email Verification';
  const greeting = adminSignup ? `Your Plant Wellness administrator account is ready, ${user.username}.` : `Welcome to Plant Wellness, ${user.username}.`;
  const transporter = createEmailTransporter();
  await transporter.verify();

  await transporter.sendMail({
    from: `Plant Wellness <${env('send_email_to_user')}>`,
    to: user.email,
    subject: adminSignup ? 'Plant Wellness — Admin Verification' : 'Plant Wellness — Verify Your Email',
    text: `${greeting}\n\nVerify your email: ${verificationUrl}\n\nThis link can be used once.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:24px auto;padding:28px;background:#fff;border:1px solid #e7ece8;border-radius:16px;color:#26332a">
        <h1 style="color:#33621c;margin:0 0 10px">Plant Wellness</h1>
        <h2>${title}</h2>
        <p>${greeting}</p>
        <p><a href="${verificationUrl}" style="display:inline-block;background:#33621c;color:#fff;padding:12px 20px;border-radius:9px;text-decoration:none;font-weight:700">Verify email</a></p>
        <p style="color:#66736a">If you did not create this account, ignore this message.</p>
      </div>`
  });
};

module.exports = sendVerificationEmail;
