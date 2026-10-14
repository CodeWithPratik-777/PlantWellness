const { encode } = require('html-entities');
const { createEmailTransporter, env } = require('./emailTransport');

const sendContactEmail = async (name, email, message) => {
  const sender = env('send_email_to_user');
  const visitor = String(email || '').trim();
  if (!sender) throw new Error('Contact recipient is not configured.');

  const transporter = createEmailTransporter();
  await transporter.verify();

  const safeName = encode(String(name || '').trim().slice(0, 120));
  const safeEmail = encode(visitor.slice(0, 200));
  const safeMessage = encode(String(message || '').trim().slice(0, 5000) || 'None');

  await transporter.sendMail({
    from: `Plant Wellness <${sender}>`,
    to: sender,
    replyTo: visitor,
    subject: `Plant Wellness contact message from ${String(name || 'visitor').trim().slice(0, 80)}`,
    text: `Name: ${name}\nEmail: ${visitor}\n\n${message}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:650px;margin:24px auto;padding:28px;background:#fff;border:1px solid #e3e9e2;border-radius:16px;color:#26332a">
        <h1 style="margin:0 0 8px;color:#33621c">Plant Wellness</h1>
        <p style="color:#6b756d;margin-top:0">New contact form submission</p>
        <hr style="border:0;border-top:1px solid #e8eee6">
        <p><strong>Name:</strong> ${safeName}</p>
        <p><strong>Email:</strong> ${safeEmail}</p>
        <p><strong>Message:</strong></p>
        <div style="white-space:pre-wrap;background:#f7faf6;border:1px solid #e2e9df;border-radius:10px;padding:14px">${safeMessage}</div>
      </div>`
  });
};

module.exports = sendContactEmail;
