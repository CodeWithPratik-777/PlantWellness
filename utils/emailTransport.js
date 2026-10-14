const nodemailer = require('nodemailer');
require('dotenv').config();

function env(name, fallback = '') {
  return String(process.env[name] || process.env[name.toUpperCase()] || fallback).trim();
}

function createEmailTransporter() {
  const user = env('send_email_to_user');
  const pass = env('send_email_pass_user');
  if (!user || !pass) throw new Error('Email service is not configured. Add the Gmail address and Gmail App Password to the environment.');

  const host = env('SMTP_HOST', 'smtp.gmail.com');
  const port = Number(env('SMTP_PORT', '465')) || 465;
  const secure = String(env('SMTP_SECURE', port === 465 ? 'true' : 'false')).toLowerCase() === 'true';

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000
  });
}

module.exports = { createEmailTransporter, env };
