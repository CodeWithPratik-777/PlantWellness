const mongoose = require('mongoose');

const otpSchema = new mongoose.Schema({
    phone: { type: String, required: true },
    isVerified: {type: Boolean, default: false },
    otp: { type: String, required: true },
    reloadCode:{ type: String, default: null },
    expiresAt: { type: Date, required: true },
  });
  
  const OTP = mongoose.model('OTP', otpSchema);
  
  module.exports = OTP;