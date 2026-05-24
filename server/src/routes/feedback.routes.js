const express = require('express');
const router = express.Router();

const { asyncHandler, authUser, authAdmin } = require('../auth/checkAuth');
const feedbackController = require('../controller/feedback.controller');

// Public
router.get('/reviews', asyncHandler(feedbackController.getReviewsPage));
router.get('/product/:productId', asyncHandler(feedbackController.getFeedbackByProductId));

// Auth required
router.post('/create', authUser, asyncHandler(feedbackController.createFeedback));
router.get('/my-reviews', authUser, asyncHandler(feedbackController.getUserReviews));
router.get('/check-review/:paymentId', authUser, asyncHandler(feedbackController.checkUserReview));
router.get('/can-review/:productId', authUser, asyncHandler(feedbackController.canReviewProduct));
router.put('/:reviewId', authUser, asyncHandler(feedbackController.editReview));
router.delete('/:reviewId', authUser, asyncHandler(feedbackController.deleteReview));

// Admin
router.get('/get-all-feedback', asyncHandler(feedbackController.getAllFeedback));
router.put('/admin/reply/:reviewId', authAdmin, asyncHandler(feedbackController.addAdminReply));

module.exports = router;
