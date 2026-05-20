const { BadRequestError } = require('../core/error.response');
const { OK } = require('../core/success.response');
const UserService = require('../services/users.service');
const { getRecommendations } = require('../services/recommendation.service');

const isProduction = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Helper: set httpOnly cookies cho access + refresh token
// ---------------------------------------------------------------------------

/**
 * Set access token cookie (15 phút) + refresh token cookie (7 ngày).
 * Cả hai đều httpOnly → JS phía client không thể đọc.
 * Cookie 'logged' (không httpOnly) dùng để client biết trạng thái đăng nhập
 * mà không cần đọc token thực sự.
 */
function setAuthCookies(res, token, refreshToken) {
    // Access token — khớp với thời hạn JWT (15 phút)
    res.cookie('token', token, {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'Strict' : 'Lax',
        maxAge: 15 * 60 * 1000, // 15 phút
    });

    // Refresh token — khớp với thời hạn JWT (7 ngày)
    res.cookie('refreshToken', refreshToken, {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'Strict' : 'Lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 ngày
    });

    // Flag không-httpOnly để client JS biết đang đăng nhập (không chứa secret)
    res.cookie('logged', 1, {
        httpOnly: false,
        secure: isProduction,
        sameSite: isProduction ? 'Strict' : 'Lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
    });
}

/**
 * Xoá tất cả auth cookies khi logout.
 */
function clearAuthCookies(res) {
    res.clearCookie('token');
    res.clearCookie('refreshToken');
    res.clearCookie('logged');
}

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------
class UserController {
    // -------------------------------------------------------------------------
    // Đăng ký
    // -------------------------------------------------------------------------
    async createUser(req, res) {
        const { fullName, email, password } = req.body;
        if (!fullName || !email || !password) throw new BadRequestError('Vui lòng nhập đầy đủ thông tin');

        const { token, refreshToken } = await UserService.createUser({ fullName, email, password });
        setAuthCookies(res, token, refreshToken);

        // Không trả token/refreshToken trong body — đã lưu trong httpOnly cookie
        return new OK({ message: 'Tạo user thành công', metadata: {} }).send(res);
    }

    // -------------------------------------------------------------------------
    // Đăng nhập
    // -------------------------------------------------------------------------
    async login(req, res) {
        const { email, password } = req.body;
        if (!email || !password) throw new BadRequestError('Vui lòng nhập đầy đủ thông tin');

        const { token, refreshToken } = await UserService.login({ email, password });
        setAuthCookies(res, token, refreshToken);

        return new OK({ message: 'success', metadata: {} }).send(res);
    }

    // -------------------------------------------------------------------------
    // Lấy thông tin user hiện tại
    // -------------------------------------------------------------------------
    async auth(req, res) {
        const { id } = req.user;
        const data = await UserService.authUser(id);
        new OK({ message: 'success', metadata: data }).send(res);
    }

    // -------------------------------------------------------------------------
    // Đăng xuất
    // -------------------------------------------------------------------------
    async logout(req, res) {
        const { id } = req.user;
        // Truyền raw refresh token để xoá đúng token đó trong DB
        const refreshToken = req.cookies.refreshToken || null;

        const { status } = await UserService.logout(id, refreshToken);
        if (status === 200) {
            clearAuthCookies(res);
            return new OK({ message: 'success' }).send(res);
        }
        throw new BadRequestError('Đăng xuất thất bại');
    }

    // -------------------------------------------------------------------------
    // Làm mới access token (Refresh Token Rotation)
    // -------------------------------------------------------------------------
    async refreshToken(req, res) {
        const { refreshToken } = req.cookies;
        if (!refreshToken) throw new BadRequestError('Vui lòng đăng nhập lại');

        // Service trả về CẢ HAI token mới (rotation)
        const { token: newToken, refreshToken: newRefreshToken } = await UserService.refreshToken(refreshToken);

        // Cập nhật cả hai cookie với token mới
        setAuthCookies(res, newToken, newRefreshToken);

        return new OK({ message: 'success', metadata: {} }).send(res);
    }

    // -------------------------------------------------------------------------
    // Đăng nhập Google
    // -------------------------------------------------------------------------
    async loginGoogle(req, res) {
        const { credential } = req.body;
        const { token, refreshToken } = await UserService.loginGoogle(credential);
        setAuthCookies(res, token, refreshToken);
        new OK({ message: 'success', metadata: {} }).send(res);
    }

    // -------------------------------------------------------------------------
    // Quên mật khẩu
    // -------------------------------------------------------------------------
    async forgotPassword(req, res) {
        const { email } = req.body;
        const { token } = await UserService.forgotPassword(email);

        // Reset token lưu trong httpOnly cookie — không trả trong body
        res.cookie('tokenResetPassword', token, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'Strict' : 'Lax',
            maxAge: 5 * 60 * 1000, // 5 phút
        });

        new OK({ message: 'Mã OTP đã được gửi đến email của bạn', metadata: {} }).send(res);
    }

    // -------------------------------------------------------------------------
    // Đặt lại mật khẩu
    // -------------------------------------------------------------------------
    async resetPassword(req, res) {
        const token = req.cookies.tokenResetPassword;
        if (!token) throw new BadRequestError('Yêu cầu đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');

        const { otp, newPassword } = req.body;
        const data = await UserService.resetPassword(token, otp, newPassword);

        // Xoá cookie reset sau khi dùng xong
        res.clearCookie('tokenResetPassword');

        new OK({ message: 'success', metadata: data }).send(res);
    }

    // -------------------------------------------------------------------------
    // Quản lý user (Admin)
    // -------------------------------------------------------------------------
    async getAllUser(req, res) {
        const data = await UserService.getAllUser();
        new OK({ message: 'success', metadata: data }).send(res);
    }

    async updateUserAdmin(req, res) {
        const { id } = req.params;
        const data = await UserService.updateUserAdmin(id, req.body);
        new OK({ message: 'success', metadata: data }).send(res);
    }

    async deleteUser(req, res) {
        const { id } = req.params;
        const data = await UserService.deleteUser(id);
        new OK({ message: 'success', metadata: data }).send(res);
    }

    // -------------------------------------------------------------------------
    // Thông tin cá nhân
    // -------------------------------------------------------------------------
    async changePassword(req, res) {
        const { id } = req.user;
        const { currentPassword, newPassword } = req.body;
        if (!currentPassword || !newPassword) throw new BadRequestError('Vui lòng nhập đầy đủ thông tin');

        const data = await UserService.changePassword(id, { currentPassword, newPassword });
        new OK({ message: 'success', metadata: data }).send(res);
    }

    async updateUser(req, res) {
        const { id } = req.user;
        const { fullName, address, phone, birthDay, email } = req.body;
        const data = await UserService.updateUser(id, { fullName, address, phone, birthDay, email });
        new OK({ message: 'success', metadata: data }).send(res);
    }

    async uploadAvatar(req, res) {
        const { id } = req.user;
        const { filename } = req.file;
        const data = await UserService.uploadAvatar(id, filename);
        new OK({ message: 'success', metadata: data }).send(res);
    }

    // -------------------------------------------------------------------------
    // Dashboard
    // -------------------------------------------------------------------------
    async getDashboard(req, res) {
        const { startDate, endDate } = req.query;
        const data = await UserService.getDashboard(startDate, endDate);
        new OK({ message: 'success', metadata: data }).send(res);
    }

    // -------------------------------------------------------------------------
    // Chatbot
    // -------------------------------------------------------------------------
    async chatbot(req, res) {
        const { id } = req.user;
        const { question } = req.body;
        const data = await UserService.chatbot(question, id);
        new OK({ message: 'success', metadata: data }).send(res);
    }

    async getMessageChatbot(req, res) {
        const { id } = req.user;
        const data = await UserService.getMessageChatbot(id);
        new OK({ message: 'success', metadata: data }).send(res);
    }

    // -------------------------------------------------------------------------
    // Gợi ý tour
    // -------------------------------------------------------------------------
    async getRecommendations(req, res) {
        const { id } = req.user;
        const data = await getRecommendations(id);
        new OK({ message: 'success', metadata: data }).send(res);
    }
}

module.exports = new UserController();
