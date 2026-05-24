const modelUser = require('../models/users.model');
const modelRefreshToken = require('../models/refreshToken.model');
const modelOtp = require('../models/otp.model');
const modelMessageChatbot = require('../models/messageChatbot.model');

const {
    createToken,
    createRefreshToken,
    createResetToken,
    verifyRefreshToken,
    verifyResetToken,
    hashToken,
} = require('../utils/jwt');

const { jwtDecode } = require('jwt-decode'); // Chỉ dùng để decode Google credential (không phải JWT nội bộ)

const { ConflictRequestError, BadRequestError, AuthFailureError } = require('../core/error.response');

const otpGenerator = require('otp-generator');
const bcrypt = require('bcrypt');
const CryptoJS = require('crypto-js');
const SendMailForgotPassword = require('../utils/sendMailForgotPassword');
const { askTourAssistant } = require('../utils/chatbot');

// ---------------------------------------------------------------------------
// THỜI HẠN REFRESH TOKEN (phải khớp với JWT_REFRESH_SECRET expires = '7d')
// ---------------------------------------------------------------------------
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 ngày tính bằng ms

class UserService {
    // -------------------------------------------------------------------------
    // HELPER NỘI BỘ: Lưu refresh token vào DB (hash trước khi lưu)
    // -------------------------------------------------------------------------

    /**
     * Lưu refresh token mới vào DB.
     * Xoá tất cả token cũ của user trước — đảm bảo mỗi user chỉ có 1 phiên hợp lệ.
     * @param {string} userId
     * @param {string} refreshToken  Raw JWT refresh token
     */
    async _saveRefreshToken(userId, refreshToken) {
        const tokenHash = hashToken(refreshToken);
        const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

        // Xoá token cũ của user (nếu có) — mỗi user chỉ cần 1 refresh token hợp lệ
        await modelRefreshToken.deleteMany({ userId });

        await modelRefreshToken.create({ userId, tokenHash, expiresAt });
    }

    // -------------------------------------------------------------------------
    // AUTH: Đăng ký
    // -------------------------------------------------------------------------
    async createUser(data) {
        const { fullName, email, password } = data;

        const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
        if (!passwordRegex.test(password)) {
            throw new BadRequestError('Mật khẩu phải có ít nhất 8 ký tự, bao gồm chữ hoa, chữ thường và chữ số!');
        }

        const findUser = await modelUser.findOne({ email });
        if (findUser) throw new ConflictRequestError('Email đã tồn tại');

        const saltRounds = 10;
        const salt = bcrypt.genSaltSync(saltRounds);
        const passwordHash = bcrypt.hashSync(password, salt);

        const newUser = await modelUser.create({ fullName, email, password: passwordHash, typeLogin: 'email' });

        // Tạo token và lưu refresh token vào DB
        const token = createToken({ id: newUser._id });
        const refreshToken = createRefreshToken({ id: newUser._id });
        await this._saveRefreshToken(newUser._id, refreshToken);

        return { token, refreshToken };
    }

    // -------------------------------------------------------------------------
    // AUTH: Lấy thông tin user hiện tại (dùng cho /auth endpoint)
    // -------------------------------------------------------------------------
    async authUser(id) {
        const findUser = await modelUser.findById(id);
        if (!findUser) throw new BadRequestError('User không tồn tại');

        // Mã hoá AES để gửi về client (dùng SECRET_CRYPTO riêng biệt với JWT)
        const userString = JSON.stringify(findUser);
        const auth = CryptoJS.AES.encrypt(userString, process.env.SECRET_CRYPTO).toString();
        return auth;
    }

    // -------------------------------------------------------------------------
    // AUTH: Đăng nhập
    // -------------------------------------------------------------------------
    async login(data) {
        const { email, password } = data;

        const user = await modelUser.findOne({ email });
        if (!user) throw new BadRequestError('Tài khoản hoặc mật khẩu không chính xác');
        if (user.typeLogin === 'google') throw new BadRequestError('Tài khoản đăng nhập bằng google');

        const checkPassword = bcrypt.compareSync(password, user.password);
        if (!checkPassword) throw new BadRequestError('Tài khoản hoặc mật khẩu không chính xác');

        const token = createToken({ id: user._id });
        const refreshToken = createRefreshToken({ id: user._id });
        await this._saveRefreshToken(user._id, refreshToken);

        return { token, refreshToken };
    }

    // -------------------------------------------------------------------------
    // AUTH: Đăng xuất
    // -------------------------------------------------------------------------

    /**
     * Xoá refresh token khỏi DB ngay khi logout.
     * Nếu có raw refresh token thì xoá đúng token đó (chính xác hơn).
     * Fallback: xoá tất cả token của user (trường hợp cookie bị mất).
     * @param {string} userId
     * @param {string|null} refreshToken  Raw refresh token từ cookie
     */
    async logout(userId, refreshToken) {
        if (refreshToken) {
            const tokenHash = hashToken(refreshToken);
            await modelRefreshToken.deleteOne({ tokenHash });
        } else {
            // Fallback: xoá tất cả session của user
            await modelRefreshToken.deleteMany({ userId });
        }
        return { status: 200 };
    }

    // -------------------------------------------------------------------------
    // AUTH: Làm mới access token (Refresh Token Rotation)
    // -------------------------------------------------------------------------

    /**
     * Cơ chế rotation:
     *  1. Verify chữ ký JWT của refresh token
     *  2. Kiểm tra hash có tồn tại trong DB (đảm bảo token chưa bị dùng/thu hồi)
     *  3. Xoá token cũ NGAY LẬP TỨC — nếu bị đánh cắp và dùng lại sẽ thất bại
     *  4. Phát hành cặp token mới
     *  5. Lưu refresh token mới vào DB
     */
    async refreshToken(oldRefreshToken) {
        // Bước 1: Xác thực chữ ký
        const decoded = verifyRefreshToken(oldRefreshToken);

        // Bước 2: Kiểm tra DB — token có được phép dùng không?
        const tokenHash = hashToken(oldRefreshToken);
        const storedToken = await modelRefreshToken.findOne({ tokenHash });

        if (!storedToken) {
            // Token không tồn tại trong DB → đã bị dùng rồi hoặc đã logout
            // Đây là dấu hiệu có thể bị tấn công (token reuse) → xoá toàn bộ session
            await modelRefreshToken.deleteMany({ userId: decoded.id });
            throw new AuthFailureError('Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại');
        }

        // Bước 3: Xoá token cũ (mỗi token chỉ dùng được 1 lần)
        await modelRefreshToken.deleteOne({ tokenHash });

        // Bước 4: Tạo cặp token mới
        const newToken = createToken({ id: decoded.id });
        const newRefreshToken = createRefreshToken({ id: decoded.id });

        // Bước 5: Lưu refresh token mới
        await this._saveRefreshToken(decoded.id, newRefreshToken);

        return { token: newToken, refreshToken: newRefreshToken };
    }

    // -------------------------------------------------------------------------
    // AUTH: Đăng nhập Google
    // -------------------------------------------------------------------------
    async loginGoogle(credential) {
        // jwtDecode ở đây decode Google ID Token (không phải token nội bộ) — an toàn
        const dataToken = jwtDecode(credential);
        let user = await modelUser.findOne({ email: dataToken.email });

        if (!user) {
            user = await modelUser.create({
                email: dataToken.email,
                typeLogin: 'google',
                fullName: dataToken.name,
            });
        }

        const token = createToken({ id: user._id });
        const refreshToken = createRefreshToken({ id: user._id });
        await this._saveRefreshToken(user._id, refreshToken);

        return { token, refreshToken };
    }

    // -------------------------------------------------------------------------
    // AUTH: Quên mật khẩu
    // -------------------------------------------------------------------------
    async forgotPassword(email) {
        const user = await modelUser.findOne({ email });
        if (!user) throw new BadRequestError('Tài khoản không tồn tại');

        // Dùng JWT_RESET_SECRET riêng biệt — không liên quan đến access/refresh
        const token = createResetToken({ id: user._id });

        const otp = otpGenerator.generate(6, {
            digits: true,
            lowerCaseAlphabets: false,
            upperCaseAlphabets: false,
            specialChars: false,
        });

        const otpHash = bcrypt.hashSync(otp, 10);
        await modelOtp.create({ email: user.email, otp: otpHash });
        await SendMailForgotPassword(user.email, otp);

        // Chỉ trả token, KHÔNG trả OTP — OTP chỉ gửi qua email
        return { token };
    }

    // -------------------------------------------------------------------------
    // AUTH: Đặt lại mật khẩu
    // -------------------------------------------------------------------------
    async resetPassword(token, otpUser, newPassword) {
        // Dùng verifyResetToken — tách biệt hoàn toàn khỏi verifyToken (access)
        const decoded = verifyResetToken(token);

        const user = await modelUser.findOne({ _id: decoded.id });
        if (!user) throw new BadRequestError('Tài khoản không tồn tại');

        const findOtp = await modelOtp.findOne({ email: user.email }).sort({ createdAt: -1 });
        if (!findOtp) throw new BadRequestError('Mã OTP không hợp lệ');

        const checkOtp = bcrypt.compareSync(otpUser, findOtp.otp);
        if (!checkOtp) throw new BadRequestError('Mã OTP không hợp lệ');

        // Xoá toàn bộ OTP sau khi verify thành công — tránh dùng lại
        await modelOtp.deleteMany({ email: user.email });

        const passwordHash = bcrypt.hashSync(newPassword, 10);
        user.password = passwordHash;
        await user.save();

        return user;
    }

    // -------------------------------------------------------------------------
    // USER: CRUD
    // -------------------------------------------------------------------------
    async getAllUser() {
        return modelUser.find().select('-password');
    }

    async updateUserAdmin(id, data) {
        const { fullName, email, phone, address, isAdmin, typeLogin } = data;
        const user = await modelUser.findOne({ _id: id });
        if (!user) throw new BadRequestError('Tài khoản không tồn tại');

        user.fullName = fullName;
        user.email = email;
        user.phone = phone;
        user.address = address;
        user.isAdmin = isAdmin;
        user.typeLogin = typeLogin;
        await user.save();
        return user;
    }

    async deleteUser(id) {
        const user = await modelUser.findOne({ _id: id });
        if (!user) throw new BadRequestError('Tài khoản không tồn tại');
        await user.deleteOne();
        return user;
    }

    async changePassword(id, data) {
        const { currentPassword, newPassword } = data;
        const user = await modelUser.findOne({ _id: id });
        if (!user) throw new BadRequestError('Người dùng không tồn tại');

        const isPasswordValid = bcrypt.compareSync(currentPassword, user.password);
        if (!isPasswordValid) throw new BadRequestError('Mật khẩu hiện tại không chính xác');

        user.password = bcrypt.hashSync(newPassword, 10);
        await user.save();
        return user;
    }

    async updateUser(id, data) {
        const { fullName, address, phone, birthDay, email } = data;
        const user = await modelUser.findOne({ _id: id });
        if (!user) throw new BadRequestError('Người dùng không tồn tại');

        if (email && email !== user.email) {
            const emailTaken = await modelUser.findOne({ email, _id: { $ne: id } });
            if (emailTaken) throw new ConflictRequestError('Email đã được sử dụng bởi tài khoản khác');
        }

        user.fullName = fullName;
        user.address = address;
        user.phone = phone;
        user.birthDay = birthDay;
        user.email = email;
        await user.save();
        return user;
    }

    async uploadAvatar(id, filename) {
        const user = await modelUser.findOne({ _id: id });
        if (!user) throw new BadRequestError('Người dùng không tồn tại');
        user.avatar = filename;
        await user.save();
        return user;
    }

    // -------------------------------------------------------------------------
    // CHATBOT
    // -------------------------------------------------------------------------
    async chatbot(question, userId) {
        const { text, tours } = await askTourAssistant(question);

        await modelMessageChatbot.create({ userId, sender: 'user', content: question });
        await modelMessageChatbot.create({ userId, sender: 'bot', content: text });

        return { response: text, tours };
    }

    async getMessageChatbot(userId) {
        return modelMessageChatbot.find({ userId });
    }

    // -------------------------------------------------------------------------
    // DASHBOARD
    // -------------------------------------------------------------------------
    async getDashboard(startDate, endDate) {
        try {
            const User = require('../models/users.model');
            const Product = require('../models/product.model');
            const Payment = require('../models/payment.model');
            const Feedback = require('../models/feedback.model');
            const Blog = require('../models/blog.model');
            const Category = require('../models/category.model');
            const Favourite = require('../models/favourite.model');
            const Conversation = require('../models/conversation.model');

            const dateFilter = {};
            if (startDate && endDate) {
                dateFilter.createdAt = { $gte: new Date(startDate), $lte: new Date(endDate) };
            }

            const totalUsers = await User.countDocuments(dateFilter);
            const totalProducts = await Product.countDocuments(dateFilter);
            const totalOrders = await Payment.countDocuments(dateFilter);

            const revenueMatch = { paymentStatus: { $in: ['success', 'completed'] } };
            if (Object.keys(dateFilter).length > 0) revenueMatch.createdAt = dateFilter.createdAt;

            const totalRevenue = await Payment.aggregate([
                { $match: revenueMatch },
                { $group: { _id: null, total: { $sum: '$totalCartPrice' } } },
            ]);

            const totalFeedback = await Feedback.countDocuments(dateFilter);
            const totalBlogs = await Blog.countDocuments(dateFilter);
            const totalCategories = await Category.countDocuments(dateFilter);

            const revenueByMonth = await Payment.aggregate([
                { $match: revenueMatch },
                { $group: { _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } }, revenue: { $sum: '$totalCartPrice' }, orders: { $sum: 1 } } },
                { $sort: { '_id.year': 1, '_id.month': 1 } },
                { $limit: 6 },
            ]);

            const ordersByStatus = await Payment.aggregate([
                { $match: Object.keys(dateFilter).length > 0 ? dateFilter : {} },
                { $group: { _id: '$paymentStatus', count: { $sum: 1 } } },
            ]);

            const popularTours = await Payment.aggregate([
                { $match: revenueMatch },
                { $unwind: '$items' },
                { $group: { _id: '$items.product', bookings: { $sum: 1 }, revenue: { $sum: '$items.totalItemPrice' } } },
                { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
                { $unwind: '$product' },
                { $sort: { bookings: -1 } },
                { $limit: 5 },
            ]);

            const feedbackByRating = await Feedback.aggregate([
                { $match: Object.keys(dateFilter).length > 0 ? dateFilter : {} },
                { $group: { _id: '$rating', count: { $sum: 1 } } },
                { $sort: { _id: -1 } },
            ]);

            const newUsersByMonth = await User.aggregate([
                { $match: Object.keys(dateFilter).length > 0 ? dateFilter : {} },
                { $group: { _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } }, count: { $sum: 1 } } },
                { $sort: { '_id.year': 1, '_id.month': 1 } },
                { $limit: 6 },
            ]);

            const popularDestinations = await Product.aggregate([
                { $group: { _id: '$destination', tourCount: { $sum: 1 } } },
                { $sort: { tourCount: -1 } },
                { $limit: 5 },
            ]);

            const transportStats = await Product.aggregate([
                { $unwind: '$transport' },
                { $group: { _id: '$transport', count: { $sum: 1 } } },
                { $sort: { count: -1 } },
            ]);

            const totalConversations = await Conversation.countDocuments();
            const activeConversations = await Conversation.countDocuments({ lengthIsRead: { $gt: 0 } });

            return {
                overview: { totalUsers, totalProducts, totalOrders, totalRevenue: totalRevenue[0]?.total || 0, totalFeedback, totalBlogs, totalCategories, totalConversations, activeConversations },
                charts: {
                    revenueByMonth: revenueByMonth.map((i) => ({ month: `${i._id.month}/${i._id.year}`, revenue: i.revenue, orders: i.orders })),
                    ordersByStatus: ordersByStatus.map((i) => ({ status: i._id, count: i.count })),
                    popularTours: popularTours.map((i) => ({ name: i.product.title, destination: i.product.destination, bookings: i.bookings, revenue: i.revenue })),
                    feedbackByRating: feedbackByRating.map((i) => ({ rating: i._id, count: i.count })),
                    newUsersByMonth: newUsersByMonth.map((i) => ({ month: `${i._id.month}/${i._id.year}`, count: i.count })),
                    popularDestinations: popularDestinations.map((i) => ({ destination: i._id, tourCount: i.tourCount })),
                    transportStats: transportStats.map((i) => ({ transport: i._id, count: i.count })),
                },
            };
        } catch (error) {
            console.error('Error in getDashboard:', error);
            throw error;
        }
    }
}

module.exports = new UserService();
