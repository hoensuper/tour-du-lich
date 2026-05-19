const cron = require('node-cron');
const PaymentService = require('../services/payment.service');
const CartService = require('../services/cart.service');

// Chạy mỗi ngày lúc 00:00 — tự động hoàn thành đơn đã qua ngày về
const startCronJobs = () => {
    cron.schedule('0 0 * * *', async () => {
        console.log('[Cron] Đang kiểm tra các đơn hàng cần hoàn thành...');
        try {
            const result = await PaymentService.autoCompleteExpiredTours();
            console.log(`[Cron] Hoàn thành: ${result.completedCount} đơn`);
        } catch (err) {
            console.error('[Cron] Lỗi auto-complete:', err.message);
        }
    }, { timezone: 'Asia/Ho_Chi_Minh' });

    // Chạy mỗi phút — dọn các item giỏ hàng hết TTL 5 phút và hoàn trả slots
    cron.schedule('* * * * *', async () => {
        try {
            const result = await CartService.releaseExpiredReservations();
            if (result.releasedItems > 0) {
                console.log(`[Cron] Đã hoàn trả ${result.releasedItems} slot từ giỏ hàng hết hạn`);
            }
        } catch (err) {
            console.error('[Cron] Lỗi release cart reservations:', err.message);
        }
    });

    console.log('[Cron] Đã khởi động: auto-complete đơn hàng (00:00) + giải phóng giỏ hết hạn (mỗi phút)');
};

module.exports = { startCronJobs };
