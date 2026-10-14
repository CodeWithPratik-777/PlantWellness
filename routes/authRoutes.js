const express = require('express');
const { usersHistory,getusersHistory,registerUser, authUser, logoutUser, deleteusersHistory,deleteAccount, reportDiseaseIssue,verifyEmail,forgotPassword,resetPassword,verify_update_password,contact,submit_feedback,track_cure,submit_post,delete_post,retrieve_user_data,change_username,change_profile_picture,showPhoneNumPublicly,get_posts,get_comments,like_post,comment_post,report_post,share_post,delete_comment,fetch_plant_info,getusersSharePosts,checkIsPhoneNumPublicly,delete_overall_post,retrieve_users_data,send_message,send_message_to_all,retrieve_user_inbox,delete_inbox_message,admin_view_user_inbox,admin_delete_inbox_message,deleteUsersAccount,ban_user,unban_user,retrieve_ban_users_data,retrieve_users_history_data,retrieve_community_users_data,retrieve_community_comments_users_data,delete_community_comments,retrieve_community_reports_users_data,delete_community_reported_user,delete_users_community_post,retrieve_users_feedbacks,delete_feedback,verify_phone,verify_otp,check_isverified_phone_number,remove_verified_phone_code,analyze_community,create_order,order_status,update_argoai_limit,update_cure_limit,update_soil_limit} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { adminOnly } = require('../middleware/adminMiddleware');
const router = express.Router();

router.post('/signup', registerUser);
router.post('/verify-phone', verify_phone);
router.post('/check-isverified-phone-number', check_isverified_phone_number);
router.post('/verify-otp', verify_otp);
router.post('/remove-verified-phone-code', remove_verified_phone_code);
router.post('/login', authUser);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password/:token', resetPassword);
router.post('/contact', contact);
router.post('/submit-feedback', submit_feedback);
router.post('/track-cure', protect, track_cure);
router.post('/comment', protect, comment_post);
router.post('/saveHistory',protect, usersHistory);
router.post('/report', protect, reportDiseaseIssue);
router.post('/submit-post', protect, submit_post);
router.post('/change-username', protect, change_username);
router.post('/change-profile-picture', protect, change_profile_picture);
router.post('/showPhoneNumPublicly', protect, showPhoneNumPublicly);
router.post('/reportPost', protect, report_post);
router.post('/analyze-community', protect, analyze_community);
router.post('/sharePost', share_post);

router.get('/get-posts', get_posts);
router.get('/fetch-plant-info', fetch_plant_info);
router.get('/update-cure-limit', protect, update_cure_limit);
router.get('/update-soil-limit', protect, update_soil_limit);
router.get('/get-comments', get_comments);
router.get('/retrieve-user-data', protect, retrieve_user_data);
router.get('/verify/:token', verifyEmail);
router.get('/verify-update-password', verify_update_password);
router.get('/history', protect, getusersHistory);
router.get('/sharePosts', protect, getusersSharePosts);
router.get('/checkIsPhoneNumPublicly', protect, checkIsPhoneNumPublicly);
router.get('/logout', protect, logoutUser);
router.get('/update-argoai-limit',protect, update_argoai_limit);
router.get('/check', protect, (req, res) => {
    res.status(200).json({ isAuthenticated: true });
});

  
router.delete('/history/:id', protect, deleteusersHistory);
router.delete('/delete-post', protect, delete_post);
router.delete('/delete-overall-post', protect, delete_overall_post);
router.delete('/delete-comment', protect, delete_comment);
router.delete('/delete-account', protect, deleteAccount);

router.put('/like',protect,like_post)

// Admin Routes
// Every endpoint in this section requires both authentication and role=admin.
const admin = [protect, adminOnly];

router.post('/send-message', ...admin, send_message);
router.post('/send-message-to-all', ...admin, send_message_to_all);
router.post('/admin-view-user-inbox', ...admin, admin_view_user_inbox);
router.post('/ban-user', ...admin, ban_user);
router.post('/unban-user', ...admin, unban_user);
router.post('/retrieve-users-history-data', ...admin, retrieve_users_history_data);
router.post('/retrieve-community-comments-users-data', ...admin, retrieve_community_comments_users_data);
router.post('/retrieve-community-reports-users-data', ...admin, retrieve_community_reports_users_data);

router.delete('/delete-inbox-message', protect, delete_inbox_message);
router.delete('/admin-delete-inbox-message', ...admin, admin_delete_inbox_message);
router.delete('/delete-users-account/:userId', ...admin, deleteUsersAccount);
router.delete('/delete-community-comments', ...admin, delete_community_comments);
router.delete('/delete-community-reported-user', ...admin, delete_community_reported_user);
router.delete('/delete-users-community-post', ...admin, delete_users_community_post);
router.delete('/delete-feedback', ...admin, delete_feedback);

router.get('/retrieve-user-inbox', protect, retrieve_user_inbox);
router.get('/retrieve-all-users-data', ...admin, retrieve_users_data);
router.get('/retrieve-ban-users-data', ...admin, retrieve_ban_users_data);
router.get('/retrieve-community-users-data', ...admin, retrieve_community_users_data);
router.get('/retrieve-users-feedbacks', ...admin, retrieve_users_feedbacks);

// Online Payment Routes

router.post('/create-order',protect, create_order);
router.post('/order-status',protect, order_status);

module.exports = router;
