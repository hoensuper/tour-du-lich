const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { AuthFailureError } = require('../core/error.response');

require('dotenv').config();

// ---------------------------------------------------------------------------
// Thời hạn token
// ---------------------------------------------------------------------------
const ACCESS_TOKEN_EXPIRES = '15m'; // Ngắn → giảm thiểu thiệt hại nếu bị đánh cắp
const REFRESH_TOKEN_EXPIRES = '7d'; // Dài hơn, nhưng chỉ dùng 1 lần (rotation)
const RESET_TOKEN_EXPIRES = '5m'; // Token đặt lại mật khẩu — rất ngắn

// ---------------------------------------------------------------------------
// Helpers kiểm tra env
// ---------------------------------------------------------------------------
const getAccessSecret = () => {
    if (!process.env.JWT_ACCESS_SECRET) throw new Error('JWT_ACCESS_SECRET chưa được cấu hình trong .env');
    return process.env.JWT_ACCESS_SECRET;
};

const getRefreshSecret = () => {
    if (!process.env.JWT_REFRESH_SECRET) throw new Error('JWT_REFRESH_SECRET chưa được cấu hình trong .env');
    return process.env.JWT_REFRESH_SECRET;
};

const getResetSecret = () => {
    if (!process.env.JWT_RESET_SECRET) throw new Error('JWT_RESET_SECRET chưa được cấu hình trong .env');
    return process.env.JWT_RESET_SECRET;
};

// ---------------------------------------------------------------------------
// Tạo token
// ---------------------------------------------------------------------------

/**
 * Tạo access token (HS256) — hết hạn sau 15 phút.
 * @param {object} payload  Dữ liệu nhúng vào token (ví dụ: { id: userId })
 * @returns {string}        JWT string
 */
const createToken = (payload) => {
    return jwt.sign(payload, getAccessSecret(), {
        algorithm: 'HS256',
        expiresIn: ACCESS_TOKEN_EXPIRES,
    });
};

/**
 * Tạo refresh token (HS256) — hết hạn sau 7 ngày.
 * Dùng secret KHÁC access token để hai loại token không thể hoán đổi cho nhau.
 * @param {object} payload
 * @returns {string}
 */
const createRefreshToken = (payload) => {
    return jwt.sign(payload, getRefreshSecret(), {
        algorithm: 'HS256',
        expiresIn: REFRESH_TOKEN_EXPIRES,
    });
};

/**
 * Tạo token dùng cho luồng quên mật khẩu — hết hạn sau 5 phút.
 * Dùng secret riêng, tách biệt hoàn toàn khỏi access/refresh.
 * @param {object} payload
 * @returns {string}
 */
const createResetToken = (payload) => {
    return jwt.sign(payload, getResetSecret(), {
        algorithm: 'HS256',
        expiresIn: RESET_TOKEN_EXPIRES,
    });
};

// ---------------------------------------------------------------------------
// Xác thực token
// ---------------------------------------------------------------------------

/**
 * Xác thực access token.
 * Chỉ chấp nhận thuật toán HS256 — ngăn algorithm confusion attack.
 * @param {string} token
 * @returns {object} Decoded payload
 * @throws  {AuthFailureError}
 */
const verifyToken = (token) => {
    try {
        return jwt.verify(token, getAccessSecret(), {
            algorithms: ['HS256'], // Whitelist — không cho phép 'none' hay RS256
        });
    } catch {
        throw new AuthFailureError('Vui lòng đăng nhập lại');
    }
};

/**
 * Xác thực refresh token.
 * Dùng secret riêng biệt với access token.
 * @param {string} token
 * @returns {object} Decoded payload
 * @throws  {AuthFailureError}
 */
const verifyRefreshToken = (token) => {
    try {
        return jwt.verify(token, getRefreshSecret(), {
            algorithms: ['HS256'],
        });
    } catch {
        throw new AuthFailureError('Phiên đăng nhập hết hạn, vui lòng đăng nhập lại');
    }
};

/**
 * Xác thực reset-password token.
 * @param {string} token
 * @returns {object} Decoded payload
 * @throws  {AuthFailureError}
 */
const verifyResetToken = (token) => {
    try {
        return jwt.verify(token, getResetSecret(), {
            algorithms: ['HS256'],
        });
    } catch {
        throw new AuthFailureError('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');
    }
};

// ---------------------------------------------------------------------------
// Tiện ích
// ---------------------------------------------------------------------------

/**
 * Hash token bằng SHA-256 trước khi lưu vào DB.
 * Mục đích: nếu DB bị lộ, attacker không có raw token để gửi request hợp lệ.
 * @param {string} token
 * @returns {string} Hex string 64 ký tự
 */
const hashToken = (token) => {
    return crypto.createHash('sha256').update(token).digest('hex');
};

module.exports = {
    createToken,
    createRefreshToken,
    createResetToken,
    verifyToken,
    verifyRefreshToken,
    verifyResetToken,
    hashToken,
};
