const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema({
  predicted_label: {
    type: String,
    required: true,
    unique: true, 
  },
  feedback_counts: {
    sad: {
      type: Number,
      default: 0,
    },
    neutral: {
      type: Number,
      default: 0,
    },
    happy: {
      type: Number,
      default: 0,
    },
  },
});

const Feedback = mongoose.model('Feedback', feedbackSchema);

module.exports = Feedback;
