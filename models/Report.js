const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
    historyEntryId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: 'History' 
    },
    issueType: {
        type: String,
        enum: ['incorrect-prediction', 'inappropriate-content', 'missing-information', 'other'],
        required: true
    },
    additionalComments: {
        type: String,
        trim: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        required: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

// A saved diagnosis may only be reported once, including concurrent submissions.
reportSchema.index({ historyEntryId: 1 }, { unique: true });

const Report = mongoose.model('Report', reportSchema);

module.exports = Report;
