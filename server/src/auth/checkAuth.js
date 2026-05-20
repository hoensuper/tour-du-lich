const { AuthFailureError } = require('../core/error.response');
const { verifyToken } = require('../utils/jwt');
const modelUser = require('../models/users.model');

/**
 * Wrapper bắt lỗi async cho Express middleware/controller.
 */
const asyncHandler = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/**
 * Middleware xác thực user đã đăng nhập.
 *
 * Thay đổi so với phiên bản cũ:
 *  - KHÔNG còn tra DB để lấy public key (đã bỏ per-user RSA)
 *  - verifyToken() xác thực trực tiếp bằng JWT_ACCESS_SECRET (đồng bộ)
 *  - Loại bỏ decode-before-verify: payload chỉ được đọc SAU khi chữ ký hợp lệ
 */
const authUser = (req, res, next) => {
    try {
        const token = req.cookies.token;
        if (!token) throw new AuthFailureError('Vui lòng đăng nhập');

        // verifyToken xác thực chữ ký TRƯỚC, sau đó mới trả payload
        const decoded = verifyToken(token);
        req.user = decoded;
        next();
    } catch (error) {
        next(error);
    }
};

/**
 * Middleware xác thực quyền admin.
 * Verify token trước, sau đó mới query DB kiểm tra isAdmin.
 */
const authAdmin = async (req, res, next) => {
    try {
        const token = req.cookies.token;
        if (!token) throw new AuthFailureError('Bạn không có quyền truy cập');

        const decoded = verifyToken(token);

        // Chỉ query DB SAU KHI token đã được verify — tránh DB enumeration
        const findUser = await modelUser.findOne({ _id: decoded.id });
        if (!findUser || findUser.isAdmin === false) {
            throw new AuthFailureError('Bạn không có quyền truy cập');
        }

        req.user = decoded;
        next();
    } catch (error) {
        next(error);
    }
};

module.exports = {
    asyncHandler,
    authUser,
    authAdmin,
};
