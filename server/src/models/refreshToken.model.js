const mongoose = require('mongoose');

/**
 * Model lưu trữ refresh token để hỗ trợ:
 *  - Rotation: mỗi refresh token chỉ dùng được 1 lần
 *  - Revocation: logout xoá token khỏi DB ngay lập tức
 *
 * Lưu ý: chỉ lưu HASH của token (SHA-256), không lưu raw token.
 * Nếu DB bị lộ, attacker không thể dùng hash để tạo request hợp lệ.
 */
const refreshTokenSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'user',
            required: true,
            index: true, // index để tìm nhanh khi logout (deleteMany by userId)
        },

        // SHA-256 hash của refresh token JWT gốc
        tokenHash: {
            type: String,
            required: true,
            unique: true,
        },

        // MongoDB TTL index: tự động xoá document khi hết hạn (7 ngày)
        expiresAt: {
            type: Date,
            required: true,
            index: { expires: 0 }, // expires: 0 → MongoDB xoá đúng lúc expiresAt
        },
    },
    {
        timestamps: true,
    },
);

module.exports = mongoose.model('refreshtoken', refreshTokenSchema);
