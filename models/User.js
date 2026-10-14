const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true },
  activePlan: { type: String, enum: ['free', 'premium'], default: 'free' },
  communityPostUploadLimit: { type: Number, default: 1 },
  diseaseRecoveryLimit: { type: Number, default: 2 },
  soilRecoveryLimit: { type: Number, default: 2 },
  argoAiLimit: { type: Number, default: 5 },
  activePlanExpiry: { type: Date, default: null },
  lastUsernameChange: { type: Date, default: null },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, unique: true, trim: true },
  showPhoneNumPublicly: { type: Boolean, default: false },
  country_code: { type: String, required: true, trim: true },
  password: { type: String, required: true },
  verificationToken: { type: String, select: false },
  isVerified: { type: Boolean, default: false },
  resetPasswordToken: { type: String, select: false },
  resetPasswordExpires: { type: Date, select: false, default: null },
  resetPasswordLastSent: { type: Date, select: false, default: null },
  resendCount: { type: Number, default: 0 },
  signupTimestamp: { type: Date, default: Date.now },
  profilePicture: { type: String, default: '/static/images/user profile pictures/default-profile-picture.png' },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },

  isBanned: { type: Boolean, default: false },
  banType: { type: String, default: null },
  banExpires: { type: Date, default: null },
  banReason: { type: String, default: '' },

  inbox: [
    {
      sender_username: { type: String, required: true },
      sender_profile_pic: { type: String, default: '/static/images/user profile pictures/default-profile-picture.png' },
      message: { type: String, required: true, maxlength: 3000 },
      format: { type: String, enum: ['info', 'warning', 'danger'], required: true },
      message_date: { type: Date, default: Date.now }
    }
  ]
}, { timestamps: true });

function looksLikeBcryptHash(value) {
  return typeof value === 'string' && /^\$2[aby]\$\d{2}\$/.test(value);
}

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();

  try {
    // The project previously allowed an admin password to be inserted directly
    // into MongoDB. Hash legacy plaintext on the first successful login instead
    // of permanently breaking that account.
    if (!looksLikeBcryptHash(this.password)) {
      const salt = await bcrypt.genSalt(12);
      this.password = await bcrypt.hash(this.password, salt);
    }
    next();
  } catch (error) {
    next(error);
  }
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  if (typeof enteredPassword !== 'string' || !this.password) return false;

  if (looksLikeBcryptHash(this.password)) {
    return bcrypt.compare(enteredPassword, this.password);
  }

  // Legacy plaintext fallback. If it matches, immediately upgrade the stored
  // value to bcrypt through the normal mongoose save hook.
  const matches = enteredPassword === this.password;
  if (matches) {
    this.password = enteredPassword;
    await this.save();
  }
  return matches;
};

const User = mongoose.model('User', userSchema);
module.exports = User;
