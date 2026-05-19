import { useEffect, useRef, useState } from 'react';
import { Clock, AlertTriangle, RefreshCw } from 'lucide-react';

const CART_TTL_MS = 5 * 60 * 1000; // 5 phút

/**
 * Hiển thị đồng hồ đếm ngược thời gian giữ chỗ của 1 cart item.
 * Khi hết giờ, gọi onExpire() để component cha làm mới giỏ hàng.
 */
function CartCountdown({ reservedAt, onExpire }) {
    const [remainingMs, setRemainingMs] = useState(() => {
        const elapsed = Date.now() - new Date(reservedAt).getTime();
        return Math.max(0, CART_TTL_MS - elapsed);
    });
    const expiredCalled = useRef(false);

    useEffect(() => {
        expiredCalled.current = false;

        const interval = setInterval(() => {
            const elapsed = Date.now() - new Date(reservedAt).getTime();
            const remaining = Math.max(0, CART_TTL_MS - elapsed);
            setRemainingMs(remaining);

            if (remaining === 0 && !expiredCalled.current) {
                expiredCalled.current = true;
                clearInterval(interval);
                // Delay nhỏ để cron server kịp xử lý
                setTimeout(() => onExpire?.(), 2000);
            }
        }, 1000);

        return () => clearInterval(interval);
    }, [reservedAt]);

    const minutes = Math.floor(remainingMs / 60000);
    const seconds = Math.floor((remainingMs % 60000) / 1000);
    const percent = (remainingMs / CART_TTL_MS) * 100;

    const isExpired = remainingMs === 0;
    const isDanger = remainingMs < 60000;   // < 1 phút
    const isWarning = remainingMs < 120000; // < 2 phút

    const barColor = isExpired
        ? '#d1d5db'
        : isDanger
        ? '#ef4444'
        : isWarning
        ? '#f59e0b'
        : '#3b82f6';

    const textColor = isExpired
        ? 'text-gray-400'
        : isDanger
        ? 'text-red-500'
        : isWarning
        ? 'text-amber-500'
        : 'text-blue-500';

    const bgColor = isExpired
        ? 'bg-gray-50 border-gray-200'
        : isDanger
        ? 'bg-red-50 border-red-200'
        : isWarning
        ? 'bg-amber-50 border-amber-200'
        : 'bg-blue-50 border-blue-200';

    if (isExpired) {
        return (
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${bgColor} mt-2`}>
                <RefreshCw className="w-3.5 h-3.5 text-gray-400 animate-spin" />
                <span className="text-xs text-gray-400 font-medium">Đang cập nhật giỏ hàng...</span>
            </div>
        );
    }

    return (
        <div className={`px-3 py-2 rounded-lg border ${bgColor} mt-2 transition-colors duration-500`}>
            {/* Header row */}
            <div className="flex items-center justify-between mb-1.5">
                <div className={`flex items-center gap-1.5 ${textColor}`}>
                    {isDanger ? (
                        <AlertTriangle className={`w-3.5 h-3.5 ${isDanger ? 'animate-pulse' : ''}`} />
                    ) : (
                        <Clock className="w-3.5 h-3.5" />
                    )}
                    <span className="text-xs font-semibold">
                        {isDanger ? 'Sắp hết thời gian giữ chỗ!' : 'Thời gian giữ chỗ'}
                    </span>
                </div>

                {/* Countdown digits */}
                <div
                    className={`font-mono font-black text-sm tabular-nums ${textColor} ${
                        isDanger ? 'animate-pulse' : ''
                    }`}
                >
                    {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
                </div>
            </div>

            {/* Progress bar */}
            <div className="w-full h-1.5 bg-white/60 rounded-full overflow-hidden">
                <div
                    className="h-full rounded-full transition-all duration-1000 ease-linear"
                    style={{
                        width: `${percent}%`,
                        backgroundColor: barColor,
                        boxShadow: isDanger ? `0 0 6px ${barColor}` : 'none',
                    }}
                />
            </div>

            {/* Sub-text */}
            <p className={`text-[10px] mt-1 ${textColor} opacity-80`}>
                {isDanger
                    ? 'Thanh toán ngay để không mất chỗ!'
                    : 'Tour sẽ tự động hủy nếu chưa thanh toán'}
            </p>
        </div>
    );
}

export default CartCountdown;
