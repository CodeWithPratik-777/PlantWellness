const mongoose = require('mongoose');
const Schema = mongoose.Schema;
const communitySchema = new Schema({
    user_id: {
        type: Schema.Types.ObjectId, 
        ref: 'User', 
        required: true
    },
    user_banned: {
        type: Boolean,
        default: false
    },
    post_id: { 
        type: Schema.Types.ObjectId, 
        ref: 'SharePost', 
        required: true
    },
    username: { 
        type: String, 
        required: true
    },
    phone: { 
        type: String, 
        default: "", 
    },
    role: { type: String, default: "user" },
    post_description: {
        type: String,
        required: true,
        trim: true
    },
    disease_name: {
        type: String,
        required: true,
        trim: true
    },
    file_link: {
        type: String,
        required: true
    },
    profile_pic: {
        type: String,
        required: true
    },
    comments: [
        {
            user_id: {
                type: Schema.Types.ObjectId,
                ref: 'User'
            },
            username: {
                type: String,
                required: true
            },
            comment_user_role: { type: String, default: "user" },
            profilePicture: {
                type: String, 
                required: true
            },
            comment_text: {
                type: String,
                trim: true
            },
            created_at: {
                type: Date,
                default: Date.now
            }
        }
    ],
    likes: [
        {
            user_id: {
                type: Schema.Types.ObjectId,
                ref: 'User'
            },
        }
    ],
    created_at: {
        type: Date,
        default: Date.now
    },
    reports: [
        {
          user_id: {
            type: Schema.Types.ObjectId,
            ref: 'User'
          },
          reported_at: {
            type: Date,
            default: Date.now
          }
        }
    ],
    isPosted: { 
        type: Boolean,
        default: false 
    }
});

const Community = mongoose.model('Community', communitySchema);

module.exports = Community;
