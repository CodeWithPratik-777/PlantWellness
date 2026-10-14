const mongoose = require('mongoose');
const OTP = require('../models/Otp');
const User = require('../models/User');
const History = require('../models/History');
const Community = require('../models/Community');
const SharePost = require('../models/SharePosts');
const Feedback = require('../models/Feedback');
const Report = require('../models/Report');
const crypto = require('crypto');
const sendVerificationEmail = require('../utils/userVerificationEmail');
const sendResetEmail = require('../utils/sendResetEmail');
const sendContactEmail = require('../utils/sendContactusEmail');
const sendReportDiseaseIssueEmail = require('../utils/sendReportDiseaseIssueEmail');
const sendPostReportEmail = require('../utils/sendPostReportEmail');
const validator = require('validator');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const dotenv = require('dotenv');
const Filter = require('bad-words');
const multer = require('multer');
const axios = require('axios');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const { safeDeleteNodeOwnedFile } = require('../utils/fileUtils');

const OTP_EXPIRY_TIME = 2 * 60 * 1000;

dotenv.config();
const filter = new Filter();


const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const ADMIN_EMAIL = normalizeEmail(process.env.admin_email || process.env.ADMIN_EMAIL || process.env.EMAIL_USER || process.env.send_email_to_user);
const FRONTEND_URL = (process.env.frontend_url || process.env.FRONTEND_URL || '').replace(/\/$/, '');
const BACKEND_URL = (process.env.backend_url || process.env.BACKEND_URL || '').replace(/\/$/, '');
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESET_RESEND_WINDOW_MS = 60 * 1000;

function getCookieOptions() {
  const production = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'lax',
    maxAge: 24 * 60 * 60 * 1000,
    path: '/'
  };
}

function setAuthCookie(res, token) {
  res.cookie('token', token, getCookieOptions());
}

function clearAuthCookie(res) {
  const { maxAge, ...clearOptions } = getCookieOptions();
  res.clearCookie('token', clearOptions);
}

async function deleteCommunityImageIfUnreferenced(fileLink, { communityId = null, sharePostId = null } = {}) {
  if (!fileLink) return;

  const communityRef = await Community.findOne({
    file_link: fileLink,
    ...(communityId ? { _id: { $ne: communityId } } : {})
  }).select('_id').lean();

  const shareRef = await SharePost.findOne({
    community_file_link: fileLink,
    ...(sharePostId ? { _id: { $ne: sharePostId } } : {})
  }).select('_id').lean();

  if (!communityRef && !shareRef) {
    await safeDeleteNodeOwnedFile(fileLink);
  }
}


const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '1d' });
};

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../static/images/user profile pictures');
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueName = uuidv4();
    const ext = path.extname(file.originalname);
    const fileName = `${uniqueName}${ext}`;
    cb(null, fileName);
  }
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (extname && mimetype) {
    cb(null, true);
  } else {
    cb(new Error('Only images are allowed (jpeg, jpg, png)'));
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: 1024 * 1024 * 5 }
}).single('profilePic');


const postImageStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../static/images/user community posts');
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueName = uuidv4();
    const ext = path.extname(file.originalname);
    const fileName = `${uniqueName}${ext}`;
    cb(null, fileName);
  }
});

const postImageFileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (extname && mimetype) {
    cb(null, true);
  } else {
    cb(new Error('Only images are allowed (jpeg, jpg, png)'));
  }
};

const uploadPostImage = multer({
  storage: postImageStorage,
  fileFilter: postImageFileFilter,
  limits: { fileSize: 1024 * 1024 * 5 }
}).single('plantimageUrl')


exports.usersHistory = async (req, res) => {
  const { file_link, disease_label, disease_info, date } = req.body;
  const userId = req.user._id;

  if (!disease_label || typeof disease_label !== 'string') {
    return res.status(400).json({ message: 'Disease label is required.' });
  }

  try {
    const historyEntry = await History.create({
      user: userId,
      file_link: typeof file_link === 'string' ? file_link.slice(0, 1000) : '',
      disease_label: disease_label.slice(0, 300),
      disease_info: typeof disease_info === 'string' ? disease_info.slice(0, 30000) : '',
      date: date ? new Date(date) : new Date()
    });

    // A diagnosis becomes available in the user's Share/Community area, but
    // it is not publicly visible until a community post is created.
    await SharePost.create({
      user: userId,
      file_link: historyEntry.file_link,
      disease_label: historyEntry.disease_label,
      date: historyEntry.date
    });

    return res.status(200).json({ message: 'History saved successfully.' });
  } catch (error) {
    console.error('Error saving history:', error);
    return res.status(500).json({ message: 'Error saving data.' });
  }
};

exports.getusersHistory = async (req, res) => {
  try {
    const userId = req.user._id;
    const userHistory = await History.find({ user: userId });

    if (!userHistory || userHistory.length === 0) {
      return res.status(404).json({
        message: 'Your history is currently empty.'
      });
    }

    const userDetails = await User.findById(userHistory[0].user);
    const userEmail = userDetails.email;

    res.status(200).json({ userHistory, userEmail });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error });
  }
}

exports.getusersSharePosts = async (req, res) => {
  try {
    const userId = req.user._id;
    const userPosts = await SharePost.find({ user: userId });

    res.status(200).json({ userPosts });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error });
  }
}


exports.checkIsPhoneNumPublicly = async (req, res) => {
  const userId = req.user._id;

  try {
    const user = await User.findById(userId);

    if (user.showPhoneNumPublicly) {
      res.status(200).json({ isPhoneNumPublicly: true });
    } else {
      res.status(200).json({ isPhoneNumPublicly: false });
    }

  } catch (error) {
    res.status(500).json({ message: 'Server error', error });
  }
};



exports.deleteusersHistory = async (req, res) => {
  try {
    const { id } = req.params;
    const historyEntry = await History.findOne({ _id: id, user: req.user._id });
    const deletedHistoryEntry = await History.findOneAndDelete({ _id: id, user: req.user._id });

    if (!deletedHistoryEntry) {
      return res.status(404).json({ message: 'History entry not found or not authorized to delete.' });
    }

    await Report.deleteMany({ historyEntryId: historyEntry?._id });

    // History images are owned by the Flask/AI service, not this Node service.
    // Never try to unlink them here; that was the source of the old ENOENT errors.
    return res.status(200).json({ message: 'History entry deleted successfully.' });
  } catch (error) {
    console.error('Error deleting history:', error);
    return res.status(500).json({ message: 'Server error.' });
  }
};

exports.deleteAccount = async (req, res) => {
  try {
    const userId = req.user._id;
    const user = await User.findById(userId).lean();

    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.role === 'admin') return res.status(400).json({ message: 'Administrator accounts cannot be deleted from this panel.' });

    const communityPosts = await Community.find({ user_id: userId }).lean();
    const profilePicture = user.profilePicture;

    // Remove this user's references first; image deletion happens only when no
    // remaining document points to a Node-owned community/profile image.
    await Community.updateMany(
      { 'comments.user_id': userId },
      { $pull: { comments: { user_id: userId } } }
    );
    await Community.updateMany(
      { 'likes.user_id': userId },
      { $pull: { likes: { user_id: userId } } }
    );

    const historyIds = await History.find({ user: userId }).distinct('_id');
    await Report.deleteMany({ historyEntryId: { $in: historyIds } });
    await History.deleteMany({ user: userId });
    await Community.deleteMany({ user_id: userId });
    await SharePost.deleteMany({ user: userId });
    await OTP.deleteMany({ phone: `${user.country_code}${user.phone}` });

    await User.findByIdAndDelete(userId);

    for (const post of communityPosts) {
      if (post.file_link) await deleteCommunityImageIfUnreferenced(post.file_link);
    }
    if (profilePicture && !profilePicture.includes('default-profile-picture')) {
      await safeDeleteNodeOwnedFile(profilePicture);
    }

    clearAuthCookie(res);
    return res.status(200).json({ message: 'Account and associated data deleted successfully.' });
  } catch (error) {
    console.error('Error deleting account:', error);
    return res.status(500).json({ message: 'Server error.' });
  }
};

exports.deleteUsersAccount = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: 'Invalid user ID.' });
    }

    const user = await User.findById(userId).lean();
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.role === 'admin') return res.status(400).json({ message: 'Administrator accounts cannot be deleted from this panel.' });

    const communityPosts = await Community.find({ user_id: userId }).lean();
    const profilePicture = user.profilePicture;

    await Community.updateMany(
      { 'comments.user_id': userId },
      { $pull: { comments: { user_id: userId } } }
    );
    await Community.updateMany(
      { 'likes.user_id': userId },
      { $pull: { likes: { user_id: userId } } }
    );

    const historyIds = await History.find({ user: userId }).distinct('_id');
    await Report.deleteMany({ historyEntryId: { $in: historyIds } });
    await History.deleteMany({ user: userId });
    await Community.deleteMany({ user_id: userId });
    await SharePost.deleteMany({ user: userId });
    await OTP.deleteMany({ phone: `${user.country_code}${user.phone}` });
    await User.findByIdAndDelete(userId);

    for (const post of communityPosts) {
      if (post.file_link) await deleteCommunityImageIfUnreferenced(post.file_link);
    }
    if (profilePicture && !profilePicture.includes('default-profile-picture')) {
      await safeDeleteNodeOwnedFile(profilePicture);
    }

    return res.status(200).json({ message: 'Account and associated data deleted successfully.' });
  } catch (error) {
    console.error('Error deleting user account:', error);
    return res.status(500).json({ message: 'Server error.' });
  }
};

exports.delete_community_comments = async (req, res) => {
  try {
    const { commentId, currentPostId } = req.body;
    if (!mongoose.Types.ObjectId.isValid(currentPostId) || !mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({ error: 'Invalid post or comment ID.' });
    }

    const post = await Community.findByIdAndUpdate(
      currentPostId,
      { $pull: { comments: { _id: commentId } } },
      { new: true }
    );

    if (!post) return res.status(404).json({ error: 'Post not found.' });
    return res.status(200).json({ message: 'Comment deleted successfully.', updatedCommentLength: post.comments.length });
  } catch (err) {
    console.error('Error deleting community comment:', err);
    return res.status(500).json({ error: 'Error deleting comment.' });
  }
};

exports.delete_community_reported_user = async (req, res) => {
  try {
    const { reportedUserId, postId } = req.body;
    if (!mongoose.Types.ObjectId.isValid(postId) || !mongoose.Types.ObjectId.isValid(reportedUserId)) {
      return res.status(400).json({ error: 'Invalid post or user ID.' });
    }

    const post = await Community.findByIdAndUpdate(
      postId,
      { $pull: { reports: { user_id: reportedUserId } } },
      { new: true }
    );

    if (!post) return res.status(404).json({ error: 'Post not found.' });
    return res.status(200).json({ message: 'Report deleted successfully.', updatedReportsLength: post.reports.length });
  } catch (err) {
    console.error('Error deleting report:', err);
    return res.status(500).json({ error: 'Error deleting report.' });
  }
};

exports.delete_users_community_post = async (req, res) => {
  try {
    const { diseaseLabel, communityPostId, sharePostId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(communityPostId)) {
      return res.status(400).json({ message: 'Invalid community post ID.' });
    }

    const postToDelete = await Community.findById(communityPostId);
    if (!postToDelete) return res.status(404).json({ message: 'Post not found.' });

    const sharePost = mongoose.Types.ObjectId.isValid(sharePostId)
      ? await SharePost.findById(sharePostId)
      : null;

    const imagePath = postToDelete.file_link;
    await Community.deleteOne({ _id: postToDelete._id });

    if (sharePost) {
      sharePost.isShared = false;
      sharePost.community_file_link = null;
      await sharePost.save();
    }

    await deleteCommunityImageIfUnreferenced(imagePath, { communityId: postToDelete._id, sharePostId });
    return res.status(200).json({ message: `Community post${diseaseLabel ? ` for ${diseaseLabel}` : ''} deleted successfully.` });
  } catch (error) {
    console.error('Error deleting admin community post:', error);
    return res.status(500).json({ message: 'An error occurred while deleting the post.' });
  }
};

exports.delete_feedback = async (req, res) => {
  const { id } = req.body;

  try {
    const feedback = await Feedback.findByIdAndDelete(id);

    if (!feedback) {
      return res.status(404).json({
        success: false,
        message: 'Feedback not found.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Feedback deleted successfully.'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'An error occurred while deleting feedback.'
    });
  }
};


exports.reportDiseaseIssue = async (req, res) => {
  const { issueType, diseaseLabel, additionalComments = '', date, historyEntryId } = req.body;
  const allowedIssueTypes = ['incorrect-prediction', 'inappropriate-content', 'missing-information', 'other'];

  if (!allowedIssueTypes.includes(issueType) || !mongoose.Types.ObjectId.isValid(historyEntryId)) {
    return res.status(400).json({ message: 'Invalid report details.' });
  }

  try {
    const history = await History.findOne({ _id: historyEntryId, user: req.user._id });
    if (!history) return res.status(404).json({ message: 'History entry not found.' });

    // One report per saved diagnosis: prevent repeated submissions/spam.
    const existingReport = await Report.findOne({ historyEntryId: history._id });
    if (existingReport || history.reported) {
      return res.status(409).json({ message: 'You have already reported this diagnosis.' });
    }

    const user = await User.findById(req.user._id).select('email username');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    await Report.create({
      historyEntryId: history._id,
      issueType,
      additionalComments: String(additionalComments || '').slice(0, 2000),
      email: user.email,
      createdAt: date ? new Date(date) : new Date()
    });
    history.reported = true;
    await history.save();

    try {
      await sendReportDiseaseIssueEmail({
        contactEmail: user.email,
        userName: user.username,
        issueType,
        diseaseLabel: String(diseaseLabel || history.disease_label || 'Unknown').slice(0, 300),
        additionalComments: String(additionalComments || '').slice(0, 2000),
        date: date || new Date().toISOString(),
        historyEntryId: history._id
      });
    } catch (emailError) {
      console.error('Disease report email failed; report was saved:', emailError);
    }

    return res.status(200).json({ message: 'Report submitted successfully.' });
  } catch (error) {
    console.error('Error submitting disease report:', error);
    return res.status(500).json({ message: 'Error submitting report.' });
  }
};

exports.verify_phone = async (req, res) => {
  const { country_code, phone_number } = req.body;

  try {
    const fullPhoneNumber = `${country_code}${phone_number}`;
    const existingOtpRecord = await OTP.findOne({ phone: fullPhoneNumber });

    const otp = crypto.randomInt(100000, 999999).toString();
    const expiryTime = Date.now() + OTP_EXPIRY_TIME;

    const smsdata = {
      sender_id: "FSTSMS",
      message: `${otp} is your OTP for phone verification. OTP will automatically expire within 2 minutes. PlantWellness.`,
      language: "english",
      route: 'q',
      numbers: phone_number,
      flash: '1'
    }

    if (existingOtpRecord) {
      if (existingOtpRecord.otp !== otp) {
        await OTP.updateOne(
          { phone: fullPhoneNumber },
          {
            otp: otp,
            expiresAt: expiryTime,
          }
        );
      }

      try {

        axios.post('https://www.fast2sms.com/dev/bulkV2', smsdata, {
          headers: { Authorization: process.env.Fast2Sms_Auth_Token }
        }).then((response) => {
          return res.status(200).json({ message: 'Resend otp sent successfully.' });
        }).catch((error) => {
          return res.status(500).json({ message: 'Error while resending OTP.' });
        })

      } catch (error) {
        return res.status(500).json({ message: 'Error while resending OTP.' });
      }

    } else {
      await OTP.create({
        phone: fullPhoneNumber,
        otp: otp,
        expiresAt: expiryTime,
      });

      try {

        axios.post('https://www.fast2sms.com/dev/bulkV2', smsdata, {
          headers: { Authorization: process.env.Fast2Sms_Auth_Token }
        }).then((response) => {
          return res.status(200).json({ message: 'OTP sent successfully.' });
        }).catch((error) => {
          return res.status(500).json({ message: 'Error while sending OTP.' });
        })

      } catch (error) {
        await OTP.deleteOne({ phone: fullPhoneNumber })
        return res.status(500).json({ message: 'Error while sending OTP.' });
      }
    }
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' });
  }
};

exports.check_isverified_phone_number = async (req, res) => {
  const { country_code, phone_number, code } = req.body;

  try {
    const fullPhoneNumber = `${country_code}${phone_number}`;

    const otpRecord = await OTP.findOne({ phone: fullPhoneNumber });
    const reloadCodeRecord = await OTP.findOne({ reloadCode: code, isVerified: true });


    if (code) {
      if (reloadCodeRecord) {
        return res.status(200).json({ message: 'This phone number was previously verified.', phone: reloadCodeRecord.phone });
      } else {
        return res.status(404).json({ message: 'This phone number was not previously verified.' });
      }
    }

    if (!otpRecord) {
      return res.status(404).json({ message: 'Phone number does not exist.' });
    }

    if (otpRecord.isVerified) {
      return res.status(200).json({ message: 'This phone number is already verified and cannot be used to sign up again.' });
    } else {
      return res.status(400).json({ message: 'Phone number is not verified.' });
    }

  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' });
  }
};






exports.verify_otp = async (req, res) => {
  const { country_code, phone_number, entered_otp } = req.body;

  try {
    const fullPhoneNumber = `${country_code}${phone_number}`;

    const reloadCode = crypto.randomBytes(6).toString('hex');
    const otpRecord = await OTP.findOne({ phone: fullPhoneNumber });

    if (!otpRecord) {
      return res.status(400).json({ error: 'We couldn’t verify your phone number due to a technical issue. Please try again later.' });
    }

    if (Date.now() > otpRecord.expiresAt) {
      await OTP.deleteOne({ phone: fullPhoneNumber });
      return res.status(400).json({ error: 'OTP has expired. Please try again.' });
    }

    if (otpRecord.otp !== entered_otp) {
      return res.status(400).json({ error: 'Invalid OTP. Please try again.' });
    }

    await OTP.updateOne(
      { phone: fullPhoneNumber },
      {
        reloadCode: reloadCode,
        $unset: { otp: "", expiresAt: "" },
        $set: { isVerified: true },
      }
    );

    return res.status(200).json({ message: 'OTP verified successfully.', reloadCode: reloadCode });
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' });
  }
};

exports.remove_verified_phone_code = async (req, res) => {
  const { code } = req.body;

  try {

    const otpRecord = await OTP.findOne({ reloadCode: code, isVerified: true });

    if (otpRecord) {
      await OTP.updateOne(
        { _id: otpRecord._id },
        {
          $unset: {
            reloadCode: null,
          },
        }
      );

      return res.status(200).json({ message: 'Reload code removed successfully.' });
    } else {
      return res.status(404).json({ message: 'OTP record not found.' });
    }
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' });
  }
};




exports.registerUser = async (req, res) => {
  const username = String(req.body.username || '').trim();
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');
  const phone = String(req.body.phone || '').trim();
  const country_code = String(req.body.country_code || '').trim();

  try {
    if (!username || !email || !password || !phone || !country_code) {
      return res.status(400).json({ success: false, message: 'All required fields must be provided.' });
    }

    const usernameExists = await User.findOne({ username });
    const restrictedUsernames = ['plantwellness', 'plant wellness', 'admin'];
    const usernameLower = username.toLowerCase();

    if (email !== ADMIN_EMAIL) {
      if (filter.isProfane(usernameLower) ||
        restrictedUsernames.includes(usernameLower) ||
        restrictedUsernames.some(restricted => usernameLower.includes(restricted))
      ) {
        return res.status(400).json({
          success: false,
          field: 'username',
          message: 'This username is restricted. Please try another one.'
        });
      }
    }

    const emailExists = await User.findOne({ email });
    if (email === ADMIN_EMAIL && !emailExists) {
      return res.status(403).json({ success: false, field: 'email', message: 'The administrator account must be provisioned by the site owner.' });
    }

    if (emailExists) {
      return res.status(400).json({
        success: false,
        field: 'email',
        message: 'Email already exists. Please use a different one.'
      });
    }

    if (usernameExists) {
      return res.status(400).json({
        success: false,
        field: 'username',
        message: 'Username already exists. Please choose another one.'
      });
    }

    if (!validator.isStrongPassword(password, { minLength: 8, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 1 })) {
      return res.status(400).json({
        success: false,
        field: 'password',
        message: 'Password must be at least 8 characters long and include at least one uppercase letter, one lowercase letter, one number, and one special character.'
      });
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');

    const user = await User.create({
      username,
      email,
      password,
      phone,
      country_code,
      verificationToken
    });

    try {
      await sendVerificationEmail(user, verificationToken, email === ADMIN_EMAIL, `${req.protocol}://${req.get('host')}`);
      await user.save();

      return res.status(201).json({
        success: true,
        message: 'Registration successful! Please verify your email.'
      });

    } catch (emailError) {
      // Do not leave an unusable account behind when SMTP fails. The user can
      // safely retry signup after the email configuration is fixed.
      try { await User.deleteOne({ _id: user._id }); await OTP.deleteMany({ phone: `${country_code}${phone}` }); } catch (cleanupError) { console.error('Signup cleanup failed:', cleanupError); }
      console.error('Signup verification email failed:', emailError);
      return res.status(502).json({
        success: false,
        message: 'We could not send the verification email right now. Please try again later.'
      });
    }

  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};


exports.verifyEmail = async (req, res) => {
  const { token } = req.params;

  try {
    const user = await User.findOne({ verificationToken: token }).select('+verificationToken');

    if (!user) {
      return res.redirect(`${req.protocol}://${req.get('host')}/404`);
    }

    user.isVerified = true;
    user.verificationToken = undefined;

    if (normalizeEmail(user.email) === ADMIN_EMAIL && user.isVerified) {
      user.role = "admin";
      user.activePlan = "premium";
      user.communityPostUploadLimit = null;
      user.activePlanExpiry = null;
    }

    await user.save();

    clearAuthCookie(res);
    return res.redirect(`${req.protocol}://${req.get('host')}/login?verified=true`);

  } catch (error) {
    console.error('Error verifying email:', error);
    return res.status(500).json({ message: error.message });
  }
};




exports.forgotPassword = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const isResendRequest = Boolean(req.body.isResendRequest);

  if (!validator.isEmail(email)) {
    return res.status(400).json({ success: false, field: 'email', message: 'Please provide a valid email address.' });
  }

  try {
    const user = await User.findOne({ email }).select('+resetPasswordToken +resetPasswordExpires +resetPasswordLastSent');

    if (!user) {
      return res.status(404).json({ success: false, field: 'email', message: 'No account exists for the provided email address.' });
    }

    if (!user.isVerified) {
      return res.status(401).json({ success: false, field: 'notVerified', message: 'Please verify your account to reset your password.' });
    }

    const now = Date.now();
    if (user.resetPasswordLastSent && now - user.resetPasswordLastSent.getTime() < RESET_RESEND_WINDOW_MS) {
      return res.status(429).json({
        success: false,
        field: 'email',
        message: 'Please wait about a minute before requesting another reset email.',
        canResend: true
      });
    }

    if (user.resendCount >= 3 && user.resetPasswordLastSent && now - user.resetPasswordLastSent.getTime() < 24 * 60 * 60 * 1000) {
      return res.status(429).json({
        success: false,
        field: 'email',
        message: 'Maximum reset-email attempts reached for today. Please try again tomorrow.'
      });
    }

    if (user.resetPasswordToken && user.resetPasswordExpires && user.resetPasswordExpires > new Date() && !isResendRequest) {
      return res.status(400).json({
        success: false,
        field: 'email',
        message: 'A reset link has already been sent. Check your email or use Resend after the cooldown.',
        canResend: true
      });
    }

    if (!user.resetPasswordLastSent || now - user.resetPasswordLastSent.getTime() >= 24 * 60 * 60 * 1000) {
      user.resendCount = 0;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetPasswordExpires = new Date(now + RESET_TOKEN_TTL_MS);
    user.resetPasswordLastSent = new Date(now);
    user.resendCount = (user.resendCount || 0) + 1;

    await user.save();

    try {
      await sendResetEmail(email, resetToken, `${req.protocol}://${req.get('host')}`);
    } catch (mailError) {
      // Do not leave the account locked behind a reset token when SMTP fails.
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = null;
      user.resetPasswordLastSent = null;
      user.resendCount = Math.max(0, (user.resendCount || 1) - 1);
      await user.save();
      console.error('Password reset email failed:', mailError);
      return res.status(502).json({ success: false, message: 'We could not deliver the reset email. Please verify the configured Gmail App Password and try again.' });
    }

    return res.status(200).json({ success: true, message: 'Password reset link sent to your email address.' });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({ success: false, message: 'Server error, please try again later.' });
  }
};

exports.resetPassword = async (req, res) => {
  const { token } = req.params;
  const password = String(req.body.password || '');

  try {
    if (!token) return res.status(400).json({ message: 'Invalid or missing reset token.' });

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({ resetPasswordToken: hashedToken }).select('+resetPasswordToken +resetPasswordExpires');

    if (!user || !user.resetPasswordExpires || user.resetPasswordExpires <= new Date()) {
      return res.status(400).json({ success: false, message: 'This password reset link is invalid or has expired. Please request a new one.' });
    }

    const isSamePassword = await user.matchPassword(password);
    if (isSamePassword) {
      return res.status(400).json({ success: false, field: 'password', message: 'New password must be different from the old one.' });
    }

    if (!validator.isStrongPassword(password, { minLength: 8, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 1 })) {
      return res.status(400).json({
        success: false,
        field: 'password',
        message: 'Password must be at least 8 characters long and include an uppercase letter, lowercase letter, number, and special character.'
      });
    }

    user.password = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = null;
    user.resetPasswordLastSent = null;
    user.resendCount = 0;
    await user.save();

    return res.status(200).json({ message: 'Password reset successfully.' });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ message: 'Server error, please try again later.' });
  }
};

exports.verify_update_password = async (req, res) => {
  const { token } = req.query;

  try {
    if (!token || typeof token !== 'string') {
      return res.redirect(`${req.protocol}://${req.get('host')}/404`);
    }
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({ resetPasswordToken: hashedToken }).select('+resetPasswordToken +resetPasswordExpires');

    if (!user || !user.resetPasswordExpires || user.resetPasswordExpires <= new Date()) {
      return res.redirect(`${FRONTEND_URL}/404`);
    }

    res.status(200).json({ message: 'Valid token.' });
  } catch (error) {
    res.status(500).json({ message: 'Server error, please try again later.' });
  }
};


exports.report_post = async (req, res) => {
  const userId = req.user._id;
  const { post_id, reason, additionalInfo = '' } = req.body;

  try {
    if (!mongoose.Types.ObjectId.isValid(post_id)) {
      return res.status(400).json({ message: 'Invalid post ID.' });
    }

    const post = await Community.findById(post_id);
    if (!post) return res.status(404).json({ message: 'Post not found.' });

    if (post.reports.some(report => report.user_id && report.user_id.equals(userId))) {
      return res.status(400).json({ message: 'You have already reported this post.' });
    }

    const date = new Date();
    post.reports.push({ user_id: userId, reported_at: date });
    await post.save();

    try {
      await sendPostReportEmail({
        post_id,
        reason: String(reason || 'other').slice(0, 100),
        additionalInfo: String(additionalInfo || '').slice(0, 2000),
        date,
        post
      });
    } catch (emailError) {
      console.error('Post report email failed; report was saved:', emailError);
    }

    return res.status(200).json({ message: 'Report submitted successfully.' });
  } catch (error) {
    console.error('Error in report_post:', error);
    return res.status(500).json({ message: 'Server error, please try again later.' });
  }
};

exports.analyze_community = async (req, res) => {
  try {
    const { disease } = req.body;
    const userId = req.user ? req.user._id : null;

    if (!disease) {
      return res.status(400).json({ message: "Disease information is required." });
    }

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized request." });
    }

    const posts = await Community.find({
      disease_name: { $regex: disease, $options: "i" },
      user_banned: false
    })
      .limit(4);

    res.status(200).json({ message: "Filtered community post", posts });

  } catch (error) {
    console.error("Error in analyze_community:", error);
    return res.status(500).json({ message: "Server error, please try again later." });
  }
};




exports.submit_feedback = async (req, res) => {
  const { feedback, predicted_label } = req.body;
  const allowedFeedback = ['sad', 'neutral', 'happy'];
  if (!allowedFeedback.includes(feedback) || !predicted_label) {
    return res.status(400).json({ message: 'Invalid feedback.' });
  }

  try {
    let feedbackDoc = await Feedback.findOne({ predicted_label });

    if (!feedbackDoc) {
      feedbackDoc = new Feedback({
        predicted_label,
        feedback_counts: { [feedback]: 1 },
      });
    } else {
      feedbackDoc.feedback_counts[feedback] += 1;
    }
    await feedbackDoc.save();

    res.status(200).json({ message: 'Feedback stored successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error, please try again later.' });
  }
};

exports.contact = async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = normalizeEmail(req.body.email);
  const message = String(req.body.message || '').trim();

  if (!name || name.length > 120) return res.status(400).json({ success: false, message: 'Please provide your name.' });
  if (!validator.isEmail(email)) return res.status(400).json({ success: false, field: 'email', message: 'Please provide a valid email address.' });
  if (!message || message.length > 5000) return res.status(400).json({ success: false, message: 'Please enter a message up to 5000 characters.' });

  try {
    await sendContactEmail(name, email, message);
    return res.status(200).json({ success: true, message: 'Your message has been sent successfully.' });
  } catch (error) {
    console.error('Contact email delivery failed:', error.message);
    return res.status(502).json({ success: false, message: 'Email delivery is temporarily unavailable. Please verify the configured Gmail App Password and try again.' });
  }
};

exports.authUser = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');
  const country_code = String(req.body.country_code || '').trim();
  const phone_number = String(req.body.phone_number || '').trim();

  try {
    let user = null;

    if (phone_number && country_code) {
      user = await User.findOne({ phone: phone_number, country_code });
      if (!user) {
        return res.status(401).json({ message: 'This phone number is not registered. Please sign up to create an account.' });
      }
    } else {
      user = await User.findOne({ email });
      if (!user) return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (user.isBanned) {
      return res.status(403).json({
        message: 'Your account has been banned.',
        banReason: user.banReason,
        banExpires: user.banExpires,
        banType: user.banType
      });
    }

    if (!user.isVerified) {
      return res.status(401).json({
        message: phone_number ? 'Your email verification is pending. Please verify your email before logging in.' : 'Email not verified. Check your email.'
      });
    }

    // Keep the configured administrator account consistent even if an older
    // database record was created before the admin role was introduced.
    if (normalizeEmail(user.email) === ADMIN_EMAIL && user.role !== 'admin') {
      user.role = 'admin';
      user.activePlan = 'premium';
      user.communityPostUploadLimit = null;
      user.argoAiLimit = null;
      user.diseaseRecoveryLimit = null;
      user.soilRecoveryLimit = null;
      user.activePlanExpiry = null;
      await user.save();
    }

    if (phone_number && country_code) {
      const token = generateToken(user._id);
      setAuthCookie(res, token);
      return res.status(200).json({ _id: user._id, username: user.username, email: user.email, role: user.role });
    }

    if (!(await user.matchPassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const token = generateToken(user._id);
    setAuthCookie(res, token);

    return res.status(200).json({
      _id: user._id,
      username: user.username,
      email: user.email,
      role: user.role
    });
  } catch (error) {
    console.error('Error authenticating user:', error);
    return res.status(500).json({ message: 'Unable to authenticate right now.' });
  }
};

exports.track_cure = async (req, res) => {
  let { curePercentage, cureLevel, historyId, generated_text } = req.body;

  try {
    const userHistory = await History.findOne({ _id: historyId, user: req.user._id });

    if (!userHistory) {
      return res.status(404).json({ message: 'User history not found' });
    }

    if (cureLevel) {
      userHistory.curePercentage = null;

      if (cureLevel === 'low') {
        userHistory.cureLevel = 29;
      } else if (cureLevel === 'moderate') {
        userHistory.cureLevel = 69;
      } else if (cureLevel === 'high') {
        userHistory.cureLevel = 99;
      } else if (cureLevel === 'fully-cure') {
        userHistory.cureLevel = 100;
      }
    } else if (curePercentage) {
      userHistory.cureLevel = null;

      if (curePercentage >= 0 && curePercentage <= 100) {
        userHistory.curePercentage = curePercentage;
      } else {
        return res.status(400).json({ message: 'Invalid cure percentage' });
      }
    }

    userHistory.disease_info = generated_text;

    await userHistory.save();

    return res.status(200).json({ message: 'Successfully updated cure information' });
  } catch (error) {
    console.error('Error updating cure information:', error);
    return res.status(500).json({ message: 'Error updating cure information' });
  }
};


exports.submit_post = (req, res) => {
  uploadPostImage(req, res, async function (err) {
    if (err) {
      return res.status(400).json({ message: err.message });
    }

    let plantimageUrl = req.file ? `/static/images/user community posts/${req.file.filename}` : null;
    let createdCommunityPostId = null;
    try {
      const { description, diseaseName, created_at, postId } = req.body;
      const user = req.user._id;

      if (!req.file) return res.status(400).json({ message: 'Please upload a post image.' });

      if (!description || !String(description).trim() || !diseaseName || !mongoose.Types.ObjectId.isValid(postId)) {
        if (plantimageUrl) await safeDeleteNodeOwnedFile(plantimageUrl);
        return res.status(400).json({ message: 'Invalid post data.' });
      }

      const userData = await User.findOne({ _id: user }, 'profilePicture username role showPhoneNumPublicly phone country_code');
      const userDoc = await User.findById(user);
      const sharePost = await SharePost.findOne({ _id: postId, user });

      if (!userData || !userDoc) {
        if (plantimageUrl) await safeDeleteNodeOwnedFile(plantimageUrl);
        return res.status(404).json({ message: 'User not found' });
      }

      if (!sharePost) {
        if (plantimageUrl) await safeDeleteNodeOwnedFile(plantimageUrl);
        return res.status(404).json({ message: 'The diagnosis history entry no longer exists.' });
      }

      const phoneToShow = userData.showPhoneNumPublicly ? `${userData.country_code}${userData.phone}` : "";

      const existingCommunityPost = await Community.findOne({ post_id: sharePost._id }).select('_id').lean();
      if (existingCommunityPost) {
        await safeDeleteNodeOwnedFile(plantimageUrl);
        return res.status(409).json({ message: 'This diagnosis has already been shared to the community.' });
      }

      if (userDoc.activePlan === 'free' && userDoc.communityPostUploadLimit === 0) {
        await safeDeleteNodeOwnedFile(plantimageUrl);
        return res.status(400).json({
          message: 'You have reached the maximum number of posts allowed for the free plan. Please upgrade your plan to post more.'
        });
      }

      const newPost = new Community({
        user_id: userDoc._id,
        post_id: postId,
        username: userData.username,
        phone: phoneToShow,
        role: userData.role,
        disease_name: diseaseName,
        post_description: description,
        file_link: plantimageUrl,
        profile_pic: userData.profilePicture,
        created_at: created_at,
        isPosted: true
      });

      await newPost.save();
      createdCommunityPostId = newPost._id;

      sharePost.isShared = true;
      sharePost.community_file_link = plantimageUrl;
      await sharePost.save();

      if (userDoc.activePlan === 'free' && userDoc.communityPostUploadLimit !== null && userDoc.communityPostUploadLimit > 0) {
        userDoc.communityPostUploadLimit -= 1;
        await userDoc.save();
      }

      return res.status(201).json({
        message: 'Post submitted successfully!',
        post: newPost
      });

    } catch (error) {
      console.error("Submit Post Error:", error);
      try {
        if (createdCommunityPostId) await Community.deleteOne({ _id: createdCommunityPostId });
        if (mongoose.Types.ObjectId.isValid(req.body.postId)) {
          await SharePost.updateOne(
            { _id: req.body.postId, user: req.user._id },
            { $set: { isShared: false, community_file_link: null } }
          );
        }
      } catch (rollbackError) {
        console.error('Post creation rollback failed:', rollbackError);
      }
      if (plantimageUrl) {
        try { await safeDeleteNodeOwnedFile(plantimageUrl); } catch (cleanupError) { console.error('Post image cleanup failed:', cleanupError); }
      }
      return res.status(500).json({
        message: 'An error occurred while submitting the post. Please try again later.',
        error: error.message
      });
    }
  });
};



exports.fetch_plant_info = async (req, res) => {
  const { card } = req.query;

  try {

    if (card === 'common') {
      const commonDiseases = await Community.aggregate([
        { $match: { isPosted: true, user_banned: false } },
        { $group: { _id: "$disease_name", count: { $sum: 1 }, postId: { $first: "$_id" } } },
        { $sort: { count: -1 } },
        { $limit: 5 }
      ]);


      const commonDiseasesHTML = `
        <div class="card-body" style="text-align: left !important;">
          <h5 class="card-title">Common Diagnosis Results </h5>
          <ul class="list-group list-group-flush">
            ${commonDiseases.map(disease =>
        `
              <li class="list-group-item"><a href="/community/share/${disease.postId}" target="_blank" data-disease="${disease._id}">${disease._id}</a> (${disease.count} posts)</li>`).join('')}
          </ul>
        </div>
      `;

      res.send(commonDiseasesHTML);
    }
    else if (card === 'discussions') {
      const topDiseases = await Community.aggregate([
        { $match: { isPosted: true, user_banned: false } },
        {
          $project: {
            _id: 1,
            disease_name: 1,
            username: 1,
            totalLikes: { $size: "$likes" }
          }
        },
        {
          $sort: { totalLikes: -1 }
        },
        {
          $group: {
            _id: "$disease_name",
            mostLikedPost: {
              $first: {
                username: "$username",
                totalLikes: "$totalLikes",
                communityId: "$_id"
              }
            }
          }
        },
        { $sort: { "mostLikedPost.totalLikes": -1 } },
        { $limit: 5 }
      ]);


      res.send(`
        <div class="card-body" style="text-align: left !important;">
            <h5 class="card-title">Top Discussions</h5>
            <ul class="list-group list-group-flush">
                ${topDiseases.map(disease => {

        const truncatedUsername = disease.mostLikedPost.username.length > 10
          ? disease.mostLikedPost.username.substring(0, 10) + "..."
          : disease.mostLikedPost.username;
        return `
                        <li class="list-group-item">
                            <a href="/community/share/${disease.mostLikedPost.communityId}" target="_blank">${disease._id} post by @${truncatedUsername}</a>
                            <span class="badge" style="background-color: #33621c !important;color: white;">${disease.mostLikedPost.totalLikes} likes</span>
                        </li>
                    `;
      }).join('')}
            </ul>
        </div>
    `);
    }
    else {
      res.status(404).send('Card not found');
    }

  } catch (error) {
    return res.status(500).json({
      message: 'An error occurred while fetching the card. Please try again later.'
    });
  }
}


exports.update_cure_limit = async (req, res) => {
  const userId = req.user._id;

  try {
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.activePlan === 'free' && user.diseaseRecoveryLimit !== null && user.diseaseRecoveryLimit === 0) {
      return res.status(400).json({
        message: 'Access limit reached! Upgrade to premium to continue.'
      });
    }

    if (user.diseaseRecoveryLimit > 0) {
      user.diseaseRecoveryLimit -= 1;
      await user.save();
    }


    return res.status(200).json({ message: 'Cure limit updated successfully!' });
  }catch (error) {    
    return res.status(500).json({ message: 'An error occurred while updating the cure limit.' });
  }
}


exports.update_soil_limit = async (req, res) => {
  const userId = req.user._id;

  try {
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.activePlan === 'free' && user.soilRecoveryLimit !== null && user.soilRecoveryLimit === 0) {
      return res.status(400).json({
        message: 'Access limit reached! Upgrade to premium to continue.'
      });
    }

    if (user.soilRecoveryLimit > 0) {
      user.soilRecoveryLimit -= 1;
      await user.save();
    }


    return res.status(200).json({ message: 'Soil limit updated successfully!' });
  }catch (error) {    
    return res.status(500).json({ message: 'An error occurred while updating the soil limit.' });
  }
}


exports.get_posts = async (req, res) => {
  try {
    const posts = await Community.find({ isPosted: true, user_banned: false })
      .sort({ created_at: -1 })
      .lean();

    return res.status(200).json({
      message: 'Posts fetched successfully!',
      posts
    });
  } catch (error) {
    console.error('Error fetching community posts:', error);
    return res.status(500).json({
      message: 'An error occurred while fetching the posts. Please try again later.'
    });
  }
};

exports.get_comments = async (req, res) => {
  try {
    const posts = await Community.find({ isPosted: true, user_banned: false })
      .select('_id comments')
      .lean();

    return res.status(200).json({
      message: 'Comments fetched successfully!',
      posts
    });
  } catch (error) {
    console.error('Error fetching community comments:', error);
    return res.status(500).json({
      message: 'An error occurred while fetching comments. Please try again later.'
    });
  }
};

exports.delete_comment = async (req, res) => {
  try {
    const { commentId, currentPostId } = req.body;
    const userId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(currentPostId) || !mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({ error: 'Invalid post or comment ID.' });
    }

    const post = await Community.findOneAndUpdate(
      {
        _id: currentPostId,
        isPosted: true,
        comments: { $elemMatch: { _id: commentId, user_id: userId } }
      },
      { $pull: { comments: { _id: commentId, user_id: userId } } },
      { new: true }
    );

    if (!post) {
      const exists = await Community.exists({ _id: currentPostId, isPosted: true });
      return res.status(exists ? 403 : 404).json({
        error: exists ? 'You can only delete your own comment.' : 'This post is no longer available.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Comment deleted successfully.',
      updatedCommentLength: post.comments.length
    });
  } catch (err) {
    console.error('Error deleting comment:', err);
    return res.status(500).json({ error: 'Unable to delete the comment right now.' });
  }
};

exports.like_post = async (req, res) => {
  const userId = req.user._id;
  const { postId } = req.body;

  try {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ message: 'Invalid post ID.' });
    }

    const existing = await Community.findOne({
      _id: postId,
      isPosted: true,
      user_banned: false
    }).select('likes');

    if (!existing) return res.status(404).json({ message: 'This post is no longer available.' });

    const alreadyLiked = existing.likes.some((like) => String(like.user_id) === String(userId));

    const updated = await Community.findOneAndUpdate(
      { _id: postId, isPosted: true, user_banned: false },
      alreadyLiked
        ? { $pull: { likes: { user_id: userId } } }
        : { $addToSet: { likes: { user_id: userId } } },
      { new: true, select: 'likes' }
    );

    if (!updated) return res.status(404).json({ message: 'This post is no longer available.' });

    return res.status(200).json({
      success: true,
      liked: !alreadyLiked,
      message: alreadyLiked ? 'Post unliked successfully.' : 'Post liked successfully.',
      likes: updated.likes
    });
  } catch (error) {
    console.error('Error liking the post:', error);
    return res.status(500).json({ message: 'An error occurred while updating your like.' });
  }
};

exports.comment_post = async (req, res) => {
  const userId = req.user._id;
  const commentText = String(req.body.comment_text || '').trim();
  const { postId } = req.body;

  try {
    if (!mongoose.Types.ObjectId.isValid(postId) || !commentText) {
      return res.status(400).json({ message: 'A valid post and comment are required.' });
    }
    if (commentText.length > 350) {
      return res.status(400).json({ message: 'Comment is too long. Please keep it under 350 characters.' });
    }

    const [post, user] = await Promise.all([
      Community.findOne({ _id: postId, isPosted: true, user_banned: false }),
      User.findById(userId).select('username role profilePicture')
    ]);

    if (!post) return res.status(404).json({ message: 'This post is no longer available.' });
    if (!user) return res.status(401).json({ message: 'Your account is no longer available.' });

    post.comments.push({
      user_id: user._id,
      username: user.username,
      comment_user_role: user.role,
      profilePicture: user.profilePicture,
      comment_text: commentText,
      created_at: new Date()
    });

    await post.save();

    return res.status(200).json({
      message: 'Comment added successfully.',
      post: { _id: post._id, comments: post.comments }
    });
  } catch (error) {
    console.error('Error adding comment:', error);
    return res.status(500).json({ message: 'Unable to add your comment right now.' });
  }
};

exports.delete_post = async (req, res) => {
  try {
    const { diseaseLabel, postId } = req.body;
    const userId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ message: 'Invalid post ID.' });
    }

    const postToDelete = await Community.findOne({
      user_id: userId,
      ...(diseaseLabel ? { disease_name: diseaseLabel } : {}),
      post_id: postId
    });

    if (!postToDelete) {
      return res.status(404).json({ message: 'Community post not found. It may already have been removed.' });
    }

    const imagePath = postToDelete.file_link;
    await Community.deleteOne({ _id: postToDelete._id });

    const sharePost = await SharePost.findById(postId);
    if (sharePost) {
      sharePost.isShared = false;
      sharePost.community_file_link = null;
      await sharePost.save();
    }

    await deleteCommunityImageIfUnreferenced(imagePath, { communityId: postToDelete._id, sharePostId: postId });

    const userDoc = await User.findById(userId);
    if (userDoc && userDoc.activePlan === 'free' && userDoc.communityPostUploadLimit !== null) {
      userDoc.communityPostUploadLimit = Math.min((userDoc.communityPostUploadLimit || 0) + 1, 1);
      await userDoc.save();
    }

    return res.status(200).json({ message: 'Post removed from the community successfully.' });
  } catch (error) {
    console.error('Error deleting post:', error);
    return res.status(500).json({ message: 'An error occurred while deleting the post.' });
  }
};

exports.delete_overall_post = async (req, res) => {
  const { postId, diseaseLabel } = req.body;
  const userId = req.user._id;

  try {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ message: 'Invalid post ID.' });
    }

    const sharePost = await SharePost.findOne({
      _id: postId,
      user: userId,
      ...(diseaseLabel ? { disease_label: diseaseLabel } : {})
    });

    const communityPost = await Community.findOne({
      user_id: userId,
      post_id: postId,
      ...(diseaseLabel ? { disease_name: diseaseLabel } : {})
    });

    if (!sharePost && !communityPost) {
      return res.status(404).json({ message: 'Post not found.' });
    }

    const communityImage = communityPost?.file_link;

    if (communityPost) {
      await Community.deleteOne({ _id: communityPost._id });
    }

    if (sharePost) {
      await SharePost.deleteOne({ _id: sharePost._id });
    }

    if (communityImage) {
      await deleteCommunityImageIfUnreferenced(communityImage, {
        communityId: communityPost?._id,
        sharePostId: postId
      });
    }

    return res.status(200).json({ message: 'Post removed successfully.' });
  } catch (error) {
    console.error('Error deleting overall post:', error);
    return res.status(500).json({ message: 'An error occurred while deleting the post.' });
  }
};

exports.share_post = async (req, res) => {
  try {
    const { postId } = req.body;

    let post;

    if (postId) {
      if (mongoose.Types.ObjectId.isValid(postId)) {
        post = await Community.findOne({ _id: postId });
      }

      if (!post) {
        post = await Community.find({ disease_name: postId, user_banned: false });
      }

      if (!post || (Array.isArray(post) && post.length === 0)) {
        return res.status(400).json({ message: 'Invalid postId.' });
      }

      return res.status(200).json({ sharedPost: true, post });
    } else {
      return res.status(400).json({ message: 'postId must be provided.' });
    }

  } catch (error) {
    console.error('Error sharing post:', error);
    return res.status(500).json({ message: 'An error occurred while sharing the post.' });
  }
}



exports.retrieve_user_data = async (req, res) => {
  const userId = req.user._id;

  try {
    const user = await User.findOne({ _id: userId, isVerified: true });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    return res.json({
      success: true,
      username: user.username,
      phone: user.phone,
      communityPostUploadLimit: user.communityPostUploadLimit,
      diseaseRecoveryLimit: user.diseaseRecoveryLimit,
      soilRecoveryLimit: user.soilRecoveryLimit,
      argoAiLimit: user.argoAiLimit,
      activePlan: user.activePlan,
      profilePicture: user.profilePicture,
      role: user.role,
      userId: user._id
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while retrieving user data.' });
  }
};


exports.change_username = async (req, res) => {
  const { username } = req.body;
  const userId = req.user._id;

  try {
    const currentUser = await User.findById(userId);
    const currentUsername = currentUser.username;
    const restrictedUsernames = ['plantwellness', 'plant wellness', 'admin'];
    const cooldownDays = 3;

    if (currentUsername.toLowerCase() === username.toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot use the same username. Please choose another one.'
      });
    }

    const lastChange = currentUser.lastUsernameChange;
    const now = new Date();
    const canChange = !lastChange || (now - lastChange) >= cooldownDays * 24 * 60 * 60 * 1000;

    if (!canChange && currentUser.role !== "admin") {
      return res.status(400).json({
        success: false,
        message: `You can only change your username once every ${cooldownDays} days.`
      });
    }

    const usernameLower = username.toLowerCase();
    if (
      currentUser.role !== 'admin' &&
      (filter.isProfane(usernameLower) ||
        restrictedUsernames.includes(usernameLower) ||
        restrictedUsernames.some(restricted => usernameLower.includes(restricted)))
    ) {
      return res.status(400).json({
        success: false,
        message: 'This username is restricted. Please try another one.'
      });
    }

    const existingUser = await User.findOne({ username, _id: { $ne: userId } });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Username already exists. Please choose another one.'
      });
    }

    if (currentUser.role !== "admin") {
      await User.updateOne({ _id: userId }, { username, lastUsernameChange: now });
    } else {
      await User.updateOne({ _id: userId }, { username });
    }

    await Community.updateMany({ user_id: userId }, { username });

    return res.json({
      success: true,
      message: 'Username updated successfully!'
    });
  } catch (error) {
    console.error('Error updating username:', error);
    return res.status(500).json({
      success: false,
      message: 'An error occurred while updating the username.'
    });
  }
};



exports.change_profile_picture = async (req, res) => {
  const userId = req.user._id;

  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    upload(req, res, async (err) => {
      if (err) {
        return res.status(400).json({ message: err.message });
      }

      if (!req.file) return res.status(400).json({ message: 'Please select a profile image.' });

      const oldProfilePic = user.profilePicture;

      if (oldProfilePic && !oldProfilePic.includes('default-profile-picture')) {
        try {
          await safeDeleteNodeOwnedFile(oldProfilePic);
        } catch (deleteError) {
          console.error('Error deleting old profile picture:', deleteError);
          // Updating the profile must not fail because an old image is missing.
        }
      }

      user.profilePicture = `/static/images/user profile pictures/${req.file.filename}`;
      await user.save();
      await Community.updateMany({ user_id: userId }, { profile_pic: user.profilePicture });

      const updateCommentsProfilePicture = await Community.find({ "comments.user_id": userId });

      for (const community of updateCommentsProfilePicture) {
        let modified = false;
        community.comments.forEach(comment => {
          if (comment.user_id.equals(userId)) {
            comment.profilePicture = user.profilePicture;
            modified = true;
          }
        });

        if (modified) {
          await community.save();
        }
      }

      res.status(200).json({
        message: 'Profile picture updated successfully',
        profilePicture: user.profilePicture
      });
    });
  } catch (error) {
    console.error('Error updating profile picture:', error);
    res.status(500).json({ message: 'Server error' });
  }
};


exports.showPhoneNumPublicly = async (req, res) => {
  const userId = req.user._id;
  const showPhoneNumPublicly = req.body.showPhoneNumPublicly === 'true' || req.body.showPhoneNumPublicly === true;

  try {
    const user = await User.findById(userId);

    if (!user) {
      return res.status(400).json({ message: 'User not found' });
    }

    user.showPhoneNumPublicly = showPhoneNumPublicly;
    await user.save();

    const communities = await Community.find({ user_id: user._id });

    for (const community of communities) {
      if (showPhoneNumPublicly) {
        community.phone = `${user.country_code}${user.phone}`;
      } else {
        community.phone = "";
      }
      await community.save();
    }

    return res.status(200).json({
      message: showPhoneNumPublicly
        ? 'Phone number is now shown publicly.'
        : 'Phone number is now hidden.'
    });

  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Admin routes 

exports.send_message = async (req, res) => {
  const { userId, message, format } = req.body;

  const senderId = req.user._id;

  try {

    const getUser = await User.findById(senderId);

    if (!getUser) {
      return res.status(404).json({ success: false, message: 'Sender not found.' });
    }

    const date = new Date();

    const updateUser = await User.findByIdAndUpdate(
      userId,
      {
        $push: {
          inbox: {
            sender_username: getUser.username,
            sender_profile_pic: getUser.profilePicture,
            message: message,
            format: format,
            message_date: date
          }
        }
      },
      { new: true }
    );

    if (!updateUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    return res.json({ success: true, data: updateUser });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while sending the message.' });
  }
};

exports.send_message_to_all = async (req, res) => {
  const { message, format } = req.body;
  const senderId = req.user._id;

  try {
    const getUser = await User.findById(senderId);

    if (!getUser) {
      return res.status(404).json({ success: false, message: 'Sender not found.' });
    }

    const date = new Date();

    const updateUser = await User.updateMany(
      { isVerified: true },
      {
        $push: {
          inbox: {
            sender_username: getUser.username,
            sender_profile_pic: getUser.profilePicture,
            message: message,
            format: format,
            message_date: date
          }
        }
      }
    );

    if (updateUser.modifiedCount === 0) {
      return res.status(404).json({ success: false, message: 'No verified users found.' });
    }

    return res.json({ success: true, data: `${updateUser.modifiedCount} users notified.` });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while sending the message.' });
  }
}



exports.retrieve_users_data = async (req, res) => {
  try {
    const user = await User.find({ role: "user" });

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    return res.json({ success: true, data: user });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while retrieving user data.' });
  }
}

exports.retrieve_ban_users_data = async (req, res) => {
  try {
    const user = await User.find({ isBanned: true });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    return res.json({ success: true, data: user });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while retrieving user data.' });
  }
}

exports.retrieve_user_inbox = async (req, res) => {
  const userId = req.user._id;

  try {
    const inboxMessages = await User.findById(userId);

    if (!inboxMessages) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    return res.json({ success: true, data: inboxMessages });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while retrieving user inbox data.' });
  }
}

exports.admin_view_user_inbox = async (req, res) => {
  const { userId } = req.body;

  try {
    const inboxMessages = await User.findById(userId);

    if (!inboxMessages) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    return res.json({ success: true, data: inboxMessages });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while retrieving user inbox data.' });
  }
}


exports.delete_inbox_message = async (req, res) => {
  const { messageId } = req.body;
  const userId = req.user._id;

  try {
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    user.inbox = user.inbox.filter(message => message._id.toString() !== messageId);

    await user.save();

    return res.json({ success: true, message: 'Message deleted successfully.' });
  } catch (error) {
    console.error('Error deleting message:', error);
    return res.status(500).json({ success: false, message: 'An error occurred while deleting the message.' });
  }
}

exports.admin_delete_inbox_message = async (req, res) => {
  const { userId, messageId } = req.body;

  try {
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    user.inbox = user.inbox.filter(message => message._id.toString() !== messageId);

    await user.save();

    return res.json({ success: true, message: 'Message deleted successfully.' });
  } catch (error) {
    console.error('Error deleting message:', error);
    return res.status(500).json({ success: false, message: 'An error occurred while deleting the message.' });
  }
}


exports.ban_user = async (req, res) => {
  const { banReason, banExpires, userId } = req.body;

  try {
    if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (user._id.equals(req.user._id) || user.role === 'admin') {
      return res.status(400).json({ success: false, message: 'Administrator accounts cannot be banned from this panel.' });
    }

    const users_community_posts = await Community.find({ user_id: userId });
    if (users_community_posts && users_community_posts.length > 0) {
      for (const post of users_community_posts) {
        post.user_banned = true;
        await post.save();
      }
    }

    let expiry = null;
    if (banExpires !== 'permanent') {
      expiry = new Date(banExpires);
      if (!banExpires || Number.isNaN(expiry.getTime()) || expiry <= new Date()) {
        return res.status(400).json({ success: false, message: 'Please provide a valid future ban expiry.' });
      }
    }

    user.isBanned = true;
    user.banReason = String(banReason || 'No reason provided').slice(0, 500);
    user.banType = banExpires === 'permanent' ? 'permanent' : null;
    user.banExpires = expiry;

    await user.save();

    return res.json({ success: true, message: 'User banned successfully.' });
  } catch (error) {
    console.error('Error banning user:', error);
    return res.status(500).json({ success: false, message: 'An error occurred while banning the user.', error });
  }
};

exports.unban_user = async (req, res) => {
  const { userId } = req.body;

  try {
    if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const users_community_posts = await Community.find({ user_id: userId });
    if (users_community_posts && users_community_posts.length > 0) {
      for (const post of users_community_posts) {
        post.user_banned = false;
        await post.save();
      }
    }

    user.isBanned = false;
    user.banReason = "";
    user.banType = "";
    user.banExpires = null;

    await user.save();

    return res.json({ success: true, message: 'User unbanned successfully.' });
  } catch (error) {
    console.error('Error banning user:', error);
    return res.status(500).json({ success: false, message: 'An error occurred while unbanning the user.', error });
  }
}


exports.retrieve_users_history_data = async (req, res) => {
  const { userId } = req.body;
  try {
    const history = await History.find({ user: userId });


    if (!history) {
      return res.status(404).json({ success: false, message: 'history not found.' });
    }

    return res.json({ success: true, usersHistory: history });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while retriving history data.', error });
  }
}


exports.retrieve_community_users_data = async (req, res) => {
  try {
    const posts = await Community.find({ isPosted: true });


    if (!posts) {
      return res.status(404).json({ success: false, message: 'posts not found.' });
    }

    return res.json({ success: true, posts: posts });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'An error occurred while retriving posts data.', error });
  }
}

exports.retrieve_users_feedbacks = async (req, res) => {
  try {
    const feedbacks = await Feedback.find();

    res.status(200).json({
      success: true,
      data: feedbacks
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'An error occurred while fetching feedback data.',
      error: error.message
    });
  }
}

exports.retrieve_community_comments_users_data = async (req, res) => {
  const { PostId } = req.body;

  try {
    if (!mongoose.Types.ObjectId.isValid(PostId)) return res.status(400).json({ message: 'Invalid post ID.' });
    const posts = await Community.findById(PostId);
    if (!posts) return res.status(404).json({ message: 'Post not found.' });

    return res.status(200).json({ message: 'Comments fetched successfully!', posts: posts.comments, PostId: posts._id });

  } catch (error) {
    return res.status(500).json({
      message: 'An error occurred while fetching the posts. Please try again later.'
    });
  }
}


exports.update_argoai_limit = async (req, res) => {
  const userId = req.user._id;

  try {
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.activePlan === 'free' && user.argoAiLimit !== null && user.argoAiLimit === 0) {
      return res.status(400).json({
        message: 'You’ve reached your daily usage limit on Agro AI. Upgrade to a premium plan to continue.'
      });
    }

    if (user.argoAiLimit > 0) {
      user.argoAiLimit -= 1;
      await user.save();
    }

    return res.status(200).json({ success: true, message: 'Agro AI limit updated successfully.' });

  } catch (error) {
    console.error('Error updating Agro AI limit:', error);
    return res.status(500).json({ success: false, message: 'An error occurred while updating the Agro AI limit.' });
  }
};


exports.retrieve_community_reports_users_data = async (req, res) => {
  const { PostId } = req.body;

  try {
    if (!mongoose.Types.ObjectId.isValid(PostId)) return res.status(400).json({ message: 'Invalid post ID.' });
    const posts = await Community.findById(PostId);

    if (!posts) {
      return res.status(404).json({
        message: 'Post not found.'
      });
    }

    const reportedUserIds = posts.reports.map(report => report.user_id).filter(Boolean);
    const reportedUsers = await User.find({ _id: { $in: reportedUserIds } });

    return res.status(200).json({ message: 'Reports and users fetched successfully!', reports: posts.reports, reportedUsers, postId: posts._id });

  } catch (error) {
    return res.status(500).json({
      message: 'An error occurred while fetching the posts. Please try again later.'
    });
  }
}


const MERCHANT_KEY = process.env.MERCHANT_KEY;
const MERCHANT_ID = process.env.MERCHANT_ID;

const MERCHANT_BASE_URL = process.env.MERCHANT_BASE_URL;
const MERCHANT_STATUS_URL = process.env.MERCHANT_STATUS_URL;

exports.create_order = async (req, res) => {
  try {
    const userId = req.user._id;
    const amount = 149;
    const orderId = uuidv4();

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.activePlan === 'premium') {
      return res.status(400).json({ message: 'You already have a premium plan' });
    }

    const paymentPayload = {
      merchantId: MERCHANT_ID,
      merchantUserId: userId,
      mobileNumber: `${user.country_code}${user.phone}`,
      amount: amount * 100,
      merchantTransactionId: orderId,
      redirectUrl: `${BACKEND_URL}/api/auth/order-status/?id=${orderId}&token=${req.cookies.token}`,
      redirectMode: 'POST',
      paymentInstrument: {
        type: 'PAY_PAGE'
      },
    };

    const payload = Buffer.from(JSON.stringify(paymentPayload)).toString('base64');
    const keyIndex = 1;
    const string = payload + '/pg/v1/pay' + MERCHANT_KEY;
    const sha256 = crypto.createHash('sha256').update(string).digest('hex');
    const checksum = sha256 + '###' + keyIndex;

    const options = {
      method: 'POST',
      url: MERCHANT_BASE_URL,
      headers: {
        accept: 'application/json',
        'Content-Type': 'application/json',
        'X-VERIFY': checksum
      },
      data: {
        request: payload
      }
    };

    const response = await axios.request(options);

    res.status(200).json({ msg: "OK", url: response.data.data.instrumentResponse.redirectInfo.url });

  } catch (error) {
    console.error("Payment Error:", error);
    res.status(500).json({ message: 'Failed to initiate payment', error: error.message });
  }
};


exports.order_status = async (req, res) => {
  try {
    const merchantTransactionId = String(req.query.id || '').trim();
    if (!merchantTransactionId) return res.status(400).json({ message: 'Missing transaction ID.' });
    const userId = req.user._id;
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const keyIndex = 1;
    const string = `/pg/v1/status/${MERCHANT_ID}/${merchantTransactionId}` + MERCHANT_KEY;
    const sha256 = crypto.createHash('sha256').update(string).digest('hex');
    const checksum = sha256 + '###' + keyIndex;

    const option = {
      method: 'GET',
      url: `${MERCHANT_STATUS_URL}/${MERCHANT_ID}/${merchantTransactionId}`,
      headers: {
        accept: 'application/json',
        'Content-Type': 'application/json',
        'X-VERIFY': checksum,
        'X-MERCHANT-ID': MERCHANT_ID
      }
    };

    const response = await axios.request(option); 

    if (response.data.success === true) {
      user.activePlan = 'premium';
      user.communityPostUploadLimit = null;
      user.argoAiLimit = null;
      user.diseaseRecoveryLimit = null;
      user.soilRecoveryLimit = null;
      user.activePlanExpiry = new Date(Date.now() + 28 * 24 * 60 * 60 * 1000);
      await user.save();
      return res.redirect(`${FRONTEND_URL}/pricing?paymentSuccessful`);
    } else {
      console.error("Payment failed:", response.data); 
      return res.redirect(`${FRONTEND_URL}/pricing?paymentFailure`);
    }
  } catch (error) {
    console.error("Payment status error:", error.message); 
    return res.status(500).json({ message: 'Failed to initiate payment', error: error.message });
  }
};


exports.logoutUser = async (req, res) => {
  clearAuthCookie(res);
  res.status(200).json({ message: 'Logged out successfully' });
};
