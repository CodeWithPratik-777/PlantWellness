const { createEmailTransporter, env } = require('./emailTransport');

function getFrontendUrl(override) {
  const url = String(
    override || env('FRONTEND_URL', env('frontend_url', ''))
  ).replace(/\/$/, '');

  if (!url || !/^https?:\/\//i.test(url)) {
    throw new Error('Missing or invalid FRONTEND_URL environment variable');
  }

  return url;
}

const sendResetEmail = async (email, resetToken, frontendBaseUrl) => {
  const resetPath = env('RESET_PASSWORD_PATH', '/update-password');
  const resetLink = `${getFrontendUrl(frontendBaseUrl)}${resetPath.startsWith('/') ? resetPath : `/${resetPath}`}?token=${encodeURIComponent(resetToken)}`;
  const transporter = createEmailTransporter();
  await transporter.verify();

  await transporter.sendMail({
    from: `Plant Wellness <${env('send_email_to_user')}>`,
    to: email,
    subject: 'Plant Wellness — Password Reset',
    text: `Reset your Plant Wellness password: ${resetLink}\n\nThis link expires in 30 minutes. If you did not request this, ignore this email.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:24px auto;padding:28px;background:#fff;border:1px solid #e7ece8;border-radius:16px;color:#26332a">
        <h1 style="color:#33621c;margin:0 0 10px">Plant Wellness</h1>
        <h2>Password reset request</h2>
        <p>You requested a password reset. This link is valid for <strong>30 minutes</strong>.</p>
        <p><a href="${resetLink}" style="display:inline-block;background:#33621c;color:#fff;padding:12px 20px;border-radius:9px;text-decoration:none;font-weight:700">Reset password</a></p>
        <p style="color:#66736a">If you did not request this, you can safely ignore this email.</p>
      </div>`
  });
};

module.exports = sendResetEmail;
