const mongoose = require('mongoose');

const SharePostsSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  file_link: String,
  community_file_link: String,
  disease_label: String,
  isShared: { 
    type: Boolean,
    default: false 
  },
  date: {
    type: Date,
    default: Date.now,
  },
});

const SharePost = mongoose.model('SharePost', SharePostsSchema);

module.exports = SharePost;
