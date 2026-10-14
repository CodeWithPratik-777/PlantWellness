const mongoose = require('mongoose');

const historySchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  file_link: String,
  disease_label: String,
  disease_info: String,
  date: {
    type: Date,
    default: Date.now,
  },
  reported: {
    type: Boolean,
    default: false,
  },
  curePercentage: {
    type: Number,
    min: 0,
    max: 100,
    default: null,  
  },
  cureLevel: {
    type: Number,
    default: null,
  }
});

const History = mongoose.model('History', historySchema);

module.exports = History;
