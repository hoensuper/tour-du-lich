const Cart = require('../models/cart.model');
const Product = require('../models/product.model');
const Coupon = require('../models/counpon.model');
const FlashSale = require('../models/flashSale.model');

const { BadRequestError } = require('../core/error.response');

const CART_TTL_MS = 5 * 60 * 1000; // 5 phút

const totalSeats = (qty) => (qty.adult || 0) + (qty.child || 0) + (qty.baby || 0);

class CartService {
    async createCart(userId, departureScheduleId, quantity, productId) {
        const product = await Product.findById(productId);
        if (!product) throw new BadRequestError('Tour không tồn tại');

        const schedule = product.departureSchedules.id(departureScheduleId);
        if (!schedule) throw new BadRequestError('Đợt khởi hành không tồn tại');
        if (schedule.status === 'soldout') throw new BadRequestError('Đợt khởi hành này đã hết chỗ');

        const seatsRequested = totalSeats(quantity);

        // Tìm giỏ hàng user
        let cart = await Cart.findOne({ user: userId });
        if (!cart) {
            cart = new Cart({ user: userId, items: [], totalCartPrice: 0 });
        }

        const existingItem = cart.items.find(
            (item) =>
                item.product.toString() === productId &&
                item.departureScheduleId.toString() === departureScheduleId,
        );

        if (existingItem) {
            // Chỉ cần thêm delta slots mới
            const deltaSeats = seatsRequested;
            if (schedule.seatsAvailable < deltaSeats) {
                throw new BadRequestError(`Tour này chỉ còn ${schedule.seatsAvailable} chỗ trống`);
            }

            existingItem.quantity.adult += quantity.adult || 0;
            existingItem.quantity.child += quantity.child || 0;
            existingItem.quantity.baby += quantity.baby || 0;
            existingItem.totalItemPrice +=
                (quantity.adult || 0) * existingItem.priceSnapshot.adult +
                (quantity.child || 0) * existingItem.priceSnapshot.child +
                (quantity.baby || 0) * existingItem.priceSnapshot.baby;
            // Reset TTL khi khách tương tác lại
            existingItem.reservedAt = new Date();

            schedule.seatsAvailable -= deltaSeats;
        } else {
            if (schedule.seatsAvailable < seatsRequested) {
                throw new BadRequestError(`Tour này chỉ còn ${schedule.seatsAvailable} chỗ trống`);
            }

            const flashSale = await FlashSale.findOne({ productId });

            const priceSnapshot = {
                adult: schedule.price.adult,
                child: schedule.price.child,
                baby: schedule.price.baby,
            };

            let totalItemPrice =
                (quantity.adult || 0) * priceSnapshot.adult +
                (quantity.child || 0) * priceSnapshot.child +
                (quantity.baby || 0) * priceSnapshot.baby;

            if (flashSale) {
                totalItemPrice = totalItemPrice * (1 - flashSale.discount / 100);
            }

            cart.items.push({
                product: productId,
                departureScheduleId,
                quantity,
                priceSnapshot,
                totalItemPrice,
                reservedAt: new Date(),
            });

            schedule.seatsAvailable -= seatsRequested;
        }

        // Cập nhật trạng thái nếu hết chỗ
        if (schedule.seatsAvailable === 0) {
            schedule.status = 'soldout';
        }

        cart.totalCartPrice = cart.items.reduce((sum, i) => sum + i.totalItemPrice, 0);

        // Lưu song song cả cart lẫn product (seats đã bị trừ)
        await Promise.all([cart.save(), product.save()]);
        return cart;
    }

    async updateCart(userId, itemId, quantity) {
        const cart = await Cart.findOne({ user: userId });
        if (!cart) throw new BadRequestError('Giỏ hàng không tồn tại');

        const item = cart.items.id(itemId);
        if (!item) throw new BadRequestError('Item không tồn tại');

        const product = await Product.findById(item.product);
        if (!product) throw new BadRequestError('Tour không tồn tại');

        const schedule = product.departureSchedules.id(item.departureScheduleId);
        if (!schedule) throw new BadRequestError('Đợt khởi hành không tồn tại');

        const oldSeats = totalSeats(item.quantity);
        const newSeats = totalSeats(quantity);
        const delta = newSeats - oldSeats;

        if (delta > 0) {
            // Tăng số lượng → cần thêm slot
            if (schedule.seatsAvailable < delta) {
                throw new BadRequestError(
                    `Tour này chỉ còn ${schedule.seatsAvailable} chỗ trống, không thể tăng thêm ${delta} chỗ`,
                );
            }
            schedule.seatsAvailable -= delta;
            if (schedule.seatsAvailable === 0) schedule.status = 'soldout';
        } else if (delta < 0) {
            // Giảm số lượng → hoàn trả slot
            schedule.seatsAvailable += Math.abs(delta);
            if (schedule.status === 'soldout') schedule.status = 'available';
        }

        item.quantity = quantity;
        item.totalItemPrice =
            (quantity.adult || 0) * item.priceSnapshot.adult +
            (quantity.child || 0) * item.priceSnapshot.child +
            (quantity.baby || 0) * item.priceSnapshot.baby;
        item.reservedAt = new Date(); // Reset TTL

        cart.totalCartPrice = cart.items.reduce((sum, i) => sum + i.totalItemPrice, 0);

        await Promise.all([cart.save(), product.save()]);
        return cart;
    }

    async deleteCartItem(userId, itemId) {
        const cart = await Cart.findOne({ user: userId });
        if (!cart) throw new BadRequestError('Giỏ hàng không tồn tại');

        const item = cart.items.id(itemId);
        if (!item) throw new BadRequestError('Item không tồn tại');

        // Hoàn trả seats về product trước khi xóa
        await _releaseSeats(item);

        cart.items = cart.items.filter((i) => i._id.toString() !== itemId);

        if (cart.items.length === 0) {
            await Cart.deleteOne({ user: userId });
            return { message: 'Đã xóa sản phẩm cuối cùng, giỏ hàng trống' };
        }

        cart.totalCartPrice = cart.items.reduce((sum, i) => sum + i.totalItemPrice, 0);
        await cart.save();
        return cart;
    }

    async applyCoupon(userId, nameCoupon) {
        const cart = await Cart.findOne({ user: userId });
        if (!cart) throw new BadRequestError('Giỏ hàng không tồn tại');

        if (cart.coupon?.code) throw new BadRequestError('Mã giảm giá đã được áp dụng');

        const coupon = await Coupon.findOne({ nameCoupon });
        if (!coupon) throw new BadRequestError('Mã giảm giá không tồn tại');

        const now = new Date();
        if (now < coupon.startDate || now > coupon.endDate) {
            throw new BadRequestError('Mã giảm giá đã hết hạn hoặc chưa được kích hoạt');
        }

        if (coupon.quantity <= 0) {
            throw new BadRequestError('Mã giảm giá đã hết lượt sử dụng');
        }

        if (cart.totalCartPrice < coupon.minPrice) {
            throw new BadRequestError(`Đơn hàng phải tối thiểu ${coupon.minPrice} VND để dùng mã này`);
        }

        const discountAmount = (cart.totalCartPrice * coupon.discount) / 100;
        cart.coupon = { code: coupon.nameCoupon, discount: coupon.discount, discountAmount };
        cart.nameCounpon = coupon.nameCoupon;
        cart.finalPrice = cart.totalCartPrice - discountAmount;

        await cart.save();
        return await Cart.findOne({ user: userId }).populate('items.product');
    }

    async removeCoupon(userId) {
        const cart = await Cart.findOne({ user: userId });
        if (!cart) throw new BadRequestError('Giỏ hàng không tồn tại');

        cart.coupon = undefined;
        cart.nameCounpon = '';
        cart.finalPrice = 0;
        await cart.save();

        return await Cart.findOne({ user: userId }).populate('items.product');
    }

    async getCartByUserId(userId) {
        const cart = await Cart.findOne({ user: userId }).populate('items.product');
        if (!cart) return { cart: null, coupon: [] };

        const today = new Date();
        const coupon = await Coupon.find({
            startDate: { $lte: today },
            endDate: { $gte: today },
            minPrice: { $lte: cart.totalCartPrice },
            quantity: { $gt: 0 },
        }).lean();

        return { cart, coupon };
    }

    async updateCartInfo(userId, email, phone, fullName, address) {
        const cart = await Cart.findOne({ user: userId });
        if (!cart) throw new BadRequestError('Giỏ hàng không tồn tại');

        cart.email = email;
        cart.phone = phone;
        cart.fullName = fullName;
        cart.address = address;

        await cart.save();
        return cart;
    }

    // Được gọi bởi cron job — hoàn trả slots cho các item hết TTL
    async releaseExpiredReservations() {
        const expiredBefore = new Date(Date.now() - CART_TTL_MS);

        const carts = await Cart.find({ 'items.reservedAt': { $lt: expiredBefore } });
        if (!carts.length) return { releasedItems: 0 };

        let releasedItems = 0;

        for (const cart of carts) {
            const expiredItems = cart.items.filter((item) => item.reservedAt < expiredBefore);

            for (const item of expiredItems) {
                await _releaseSeats(item);
                releasedItems++;
            }

            cart.items = cart.items.filter((item) => item.reservedAt >= expiredBefore);

            if (cart.items.length === 0) {
                await Cart.deleteOne({ _id: cart._id });
            } else {
                cart.totalCartPrice = cart.items.reduce((sum, i) => sum + i.totalItemPrice, 0);
                // Coupon có thể không còn hợp lệ nếu giỏ giảm — reset về 0
                if (cart.coupon?.code) {
                    cart.coupon = undefined;
                    cart.nameCounpon = '';
                    cart.finalPrice = 0;
                }
                await cart.save();
            }
        }

        return { releasedItems };
    }
}

// Helper nội bộ: hoàn trả seatsAvailable cho 1 cart item
async function _releaseSeats(item) {
    const seatsToReturn = totalSeats(item.quantity);
    if (seatsToReturn === 0) return;

    await Product.updateOne(
        { 'departureSchedules._id': item.departureScheduleId },
        {
            $inc: { 'departureSchedules.$.seatsAvailable': seatsToReturn },
            $set: { 'departureSchedules.$.status': 'available' },
        },
    );
}

module.exports = new CartService();
