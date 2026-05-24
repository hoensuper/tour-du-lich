# 📝 Đáp Án 27 Câu Hỏi Bảo Vệ Đồ Án

> **Nguyên tắc trả lời:** Ngắn gọn, dùng ví dụ từ code thực tế của project, thừa nhận điểm chưa làm được và nêu hướng cải thiện.

---

## 🏗️ NHÓM 1 — Kiến Trúc & Thiết Kế

### Câu 1 — Tại sao chọn MongoDB?

**Trả lời:**

Dữ liệu trung tâm của project là **tour** — mỗi tour có mảng `departureSchedules` với nhiều lịch khởi hành, mỗi lịch có giá riêng, khách sạn riêng, số chỗ riêng. Nếu dùng SQL, em phải tạo ít nhất 3 bảng riêng (`tours`, `departure_schedules`, `prices`) và JOIN mỗi khi query. Với MongoDB, toàn bộ thông tin của 1 tour nằm trong **1 document duy nhất**, đọc rất nhanh.

Cụ thể trong `product.model.js`, `departureSchedules` được nhúng trực tiếp:
```js
departureSchedules: [{ departureDate, returnDate, hotel, price, seatsAvailable }]
```
Khi hiển thị trang chi tiết tour, em chỉ cần **1 query** thay vì 3 JOIN.

**Khi giảng viên phản bác về ACID:**  
Em thừa nhận: MongoDB không có ACID transaction xuyên nhiều collection mạnh như SQL. Tuy nhiên trong project, hầu hết nghiệp vụ quan trọng (giảm số chỗ + lưu giỏ hàng) đều nằm trong **cùng 1 document** — MongoDB đảm bảo atomic ở cấp document. Với nghiệp vụ phức tạp hơn như thanh toán, em dùng `Promise.all` để đảm bảo tính nhất quán.

**Điểm yếu đã cân nhắc:** Document size giới hạn 16MB; không có foreign key constraint tự động; query phức tạp phải dùng `$lookup` (tương đương JOIN) không trực quan bằng SQL.

---

### Câu 2 — Controller vs Service Layer

**Trả lời:**

- **Controller** chỉ làm 1 việc: nhận request, gọi service, trả response. Không chứa logic nghiệp vụ.
- **Service** chứa toàn bộ logic: validate dữ liệu, xử lý nghiệp vụ, tương tác DB.

**Ví dụ luồng đặt tour:**
```
User bấm "Giữ chỗ"
  → POST /api/cart/create
  → cart.routes.js  →  authUser middleware (verify JWT)
  → CartController.createCart()  →  chỉ gọi CartService.createCart()
  → CartService.createCart():
      1. Tìm Product trong DB
      2. Kiểm tra seatsAvailable
      3. Tạo/cập nhật Cart document
      4. Trừ seatsAvailable trong Product
      5. Promise.all([cart.save(), product.save()])
  → Controller nhận kết quả → trả JSON 200
```

**Tại sao không gộp vào Controller?**  
Nếu gộp, khi logic thay đổi (ví dụ thêm kiểm tra flash sale), em phải sửa Controller — vi phạm **Single Responsibility Principle**. Service cũng dễ tái sử dụng: cả API web lẫn cron job đều gọi được `CartService.releaseExpiredReservations()` mà không cần qua HTTP.

---

### Câu 3 — Context API vs Redux

**Trả lời:**

Em chọn Context API vì:
- Project có **1 global state chính**: thông tin user (`dataUser`) và giỏ hàng (`dataCart`)
- Context API có sẵn trong React, không cần cài thêm thư viện
- Với quy mô đồ án, việc setup Redux (actions, reducers, store) tốn công không tương xứng

**Nhược điểm đã gặp:** Khi `Provider` cập nhật bất kỳ state nào (ví dụ `newMessage`), tất cả component dùng `useStore()` đều re-render. Em xử lý bằng cách tách riêng các state ít thay đổi và chỉ lấy những gì cần trong từng component.

**Nếu scale lên gấp 10 lần:** Em sẽ chuyển sang **Zustand** — nhẹ hơn Redux, viết ít boilerplate hơn, và hỗ trợ subscribe theo từng slice state để tránh re-render không cần thiết.

---

### Câu 4 — Embedded Document vs Reference

**Trả lời:**

Em nhúng `departureSchedules` vào `product` vì:
- Khi hiển thị tour, luôn cần cả thông tin lịch trình → 1 query thay vì 2
- Lịch trình không được chia sẻ giữa nhiều tour → không cần reference

**Nhược điểm:**
- MongoDB giới hạn 1 document tối đa **16MB**. Nếu 1 tour có 500 lịch trình × ~500 bytes/lịch = ~250KB — vẫn an toàn, nhưng sẽ là vấn đề nếu lên hàng nghìn lịch
- Khi update 1 lịch trình (ví dụ giảm số chỗ), phải load và save toàn bộ document tour

**Khi nào dùng Reference:**  
Khi dữ liệu được nhiều entity dùng chung (ví dụ `category` được nhiều tour dùng → em dùng reference `category: { type: ObjectId, ref: 'category' }`), hoặc khi sub-document có thể tăng không giới hạn.

---

## 🗄️ NHÓM 2 — Database & Logic Nghiệp Vụ

### Câu 5 — Race Condition giữ chỗ

**Trả lời:**

Luồng hiện tại trong `cart.service.js`:
```js
// Bước 1: Đọc seatsAvailable
if (schedule.seatsAvailable < seatsRequested) throw error;
// Bước 2: Trừ đi
schedule.seatsAvailable -= seatsRequested;
// Bước 3: Lưu
await Promise.all([cart.save(), product.save()]);
```

**Nguy cơ oversell có tồn tại:** Nếu 2 request cùng đọc `seatsAvailable = 1` ở Bước 1 trước khi bất kỳ request nào kịp lưu, cả 2 đều vượt qua kiểm tra và trừ xuống -1.

**MongoDB có hỗ trợ transaction** từ phiên bản 4.0 (với replica set). Em chưa dùng vì môi trường dev dùng standalone MongoDB.

**Giải pháp đúng:** Dùng `$inc` atomic của MongoDB:
```js
await Product.updateOne(
  { _id: productId, 'departureSchedules._id': scheduleId,
    'departureSchedules.seatsAvailable': { $gte: seatsRequested } },
  { $inc: { 'departureSchedules.$.seatsAvailable': -seatsRequested } }
)
```
Lệnh này atomic — MongoDB đảm bảo không có 2 request nào đồng thời trừ cùng 1 chỗ. Đây là điểm em nhìn nhận cần cải thiện nếu đưa hệ thống vào production thực tế.

---

### Câu 6 — Price Snapshot

**Trả lời:**

Em lưu `priceSnapshot` trong cart item vì giá tour **có thể thay đổi bất cứ lúc nào** bởi admin.

**Ví dụ nếu không có snapshot:**
1. User thêm tour vào giỏ lúc 10:00 — giá 2.000.000đ
2. Admin đổi giá tour xuống 1.500.000đ lúc 10:30
3. User checkout lúc 11:00 → hệ thống tính 1.500.000đ, không phải giá user đã thấy

Điều này vi phạm kỳ vọng của user và có thể gây tranh chấp.

**Pattern này gọi là:** "Price Snapshot" hay "Immutable Order Line" — rất phổ biến trong e-commerce (Shopee, Tiki đều làm vậy). Giá lúc đặt hàng được **đóng băng** vào order, độc lập với giá hiện tại của sản phẩm.

---

### Câu 7 — Cron Job & Scalability

**Trả lời:**

Cron job trong `cronJobs.js` chạy mỗi phút:
```js
cron.schedule('* * * * *', releaseExpiredReservations)
```

**Vấn đề với 100.000 cart item:**
Query phải scan toàn bộ cart items để tìm `reservedAt < now - 5min`. Nếu không có index trên trường `reservedAt`, MongoDB phải full scan — rất chậm.

**Nếu deploy 2 server:** Cả 2 server đều chạy cron job → cùng lúc xử lý cùng một set cart items → có thể hoàn trả ghế 2 lần, gây số ghế bị cộng dư.

**Giải pháp tốt hơn:**
1. **MongoDB TTL Index** — thêm index `{ reservedAt: 1, expireAfterSeconds: 300 }` để MongoDB tự xóa cart item hết hạn, không cần cron job
2. **Bull Queue / Redis** — dùng job queue để đảm bảo mỗi task chỉ chạy 1 lần dù có nhiều server

---

### Câu 8 — Coupon & Concurrency

**Trả lời:**

**Có tồn tại lỗ hổng:** Nếu 2 user cùng apply coupon `quantity = 1` đồng thời:
1. Cả 2 đều query thấy `quantity = 1` → hợp lệ
2. Cả 2 đều apply thành công trước khi bên nào giảm `quantity`

**Trong code hiện tại**, em kiểm tra coupon hợp lệ nhưng chưa dùng atomic operation để trừ số lượng.

**Giải pháp đúng:**
```js
const result = await Coupon.findOneAndUpdate(
  { _id: couponId, quantity: { $gt: 0 } },
  { $inc: { quantity: -1 } },
  { new: true }
)
if (!result) throw new Error('Coupon đã hết lượt sử dụng')
```
`findOneAndUpdate` với `$inc` là atomic — MongoDB đảm bảo chỉ 1 user thắng trong race condition. Đây là điểm em thừa nhận cần fix nếu hệ thống đi vào production.

---

## 🔐 NHÓM 3 — Bảo Mật & Authentication

### Câu 9 — JWT vs Session

**Trả lời:**

**Lý do chọn JWT:**
- Project có **Socket.IO** — khi client kết nối WebSocket, không có cookie request truyền thống. JWT trong cookie được đọc từ handshake header
- **Stateless** — server không cần lưu session, xác thực hoàn toàn bằng chữ ký cryptographic → mỗi request không cần query DB
- Phù hợp với kiến trúc có thể scale ra nhiều server (mỗi server tự verify được, không cần share session store)

**Nhược điểm lớn nhất của JWT:**
Token đã phát không thể thu hồi ngay lập tức. Nếu bị đánh cắp, access token vẫn hợp lệ cho đến khi hết hạn 15 phút. Đây là lý do em đặt access token chỉ **15 phút** — thiệt hại tối đa chỉ 15 phút.

**Access token vs Refresh token:**
- **Access token (15 phút):** Gửi kèm mỗi request để xác thực. Ngắn hạn để giảm rủi ro nếu bị lộ.
- **Refresh token (7 ngày):** Chỉ dùng để lấy access token mới khi hết hạn. Lưu trong DB (dạng hash) để có thể thu hồi ngay khi logout.

---

### Câu 10 — Refresh Token Rotation

**Trả lời (từng bước từ code thực tế):**

**1. User gọi `/refresh-token` (từ cookie tự động)**

**2. Server xử lý trong `users.service.js`:**
```
a. verifyRefreshToken(token)    → kiểm tra chữ ký JWT
b. hashToken(token)             → SHA-256 hash
c. findOne({ tokenHash })       → tra DB xem token có tồn tại không
d. deleteOne({ tokenHash })     → XÓA token cũ ngay lập tức
e. createToken + createRefreshToken → tạo cặp token mới
f. _saveRefreshToken()          → lưu hash của token mới vào DB
```

**3. Token cũ bị xóa hoàn toàn khỏi DB.**

**4. Nếu attacker dùng token trước:**
- Attacker dùng token → server xóa token đó khỏi DB → phát token mới cho attacker
- Người dùng thật dùng token cũ (đã bị xóa) → `findOne` không tìm thấy → **server xóa toàn bộ session của user đó** và trả lỗi 401
- Người dùng thật bị logout → phải đăng nhập lại → **phát hiện tài khoản có thể đang bị xâm phạm**

Đây là cơ chế phát hiện token theft trong Refresh Token Rotation.

---

### Câu 11 — Hash Token trong DB

**Trả lời:**

Em dùng `crypto.createHash('sha256').update(token).digest('hex')` trước khi lưu.

**Tại sao không lưu raw token:**
Nếu DB bị lộ (SQL injection, insider threat, backup bị đánh cắp), attacker có raw token → có thể dùng ngay để gọi `/refresh-token` mà không cần crack gì cả.

**Hash bảo vệ thế nào:**
SHA-256 là **one-way function** — không thể từ hash suy ra token gốc. Attacker có hash không thể tạo ra request hợp lệ vì server cần raw token từ cookie, hash chỉ dùng để tra cứu.

**Attacker có DB dump:**
- ✅ Biết được: hash value của các token
- ❌ Không thể: reconstruct raw JWT → không thể dùng để refresh
- ❌ Không thể: forge new JWT (không có JWT_REFRESH_SECRET)

---

### Câu 12 — Algorithm Confusion Attack

**Trả lời:**

**Lỗ hổng decode-before-verify (code cũ):**
```js
const { id } = jwtDecode(token);      // ← decode KHÔNG verify chữ ký
const apiKey = await findOne({ userId: id }); // ← dùng data chưa tin cậy
jwt.verify(token, apiKey.publicKey);  // ← mới verify
```
Attacker tạo JWT giả với `id` bất kỳ → `jwtDecode` trả về id đó → server query DB với id giả → nếu id không tồn tại, lỗi "Cannot read property of null" thay vì "Invalid signature" → attacker dùng error response để **đoán xem userId nào tồn tại trong hệ thống** (user enumeration).

**Algorithm Confusion Attack:**
JWT header có trường `alg`. Nếu server không chỉ định algorithm khi verify, attacker có thể gửi token với `alg: "none"` (không có chữ ký) và server vẫn chấp nhận. Hoặc đổi từ RS256 (asymmetric) sang HS256 (symmetric), dùng public key làm secret.

**Fix của em:**
```js
jwt.verify(token, JWT_ACCESS_SECRET, { algorithms: ['HS256'] })
```
Whitelist chỉ `HS256` → server từ chối mọi token dùng algorithm khác, kể cả `none`.

---

### Câu 13 — HttpOnly Cookie

**Trả lời:**

**httpOnly cookie an toàn hơn localStorage vì:**
- JavaScript phía client (`document.cookie`) **không đọc được** httpOnly cookie
- Nếu trang web bị XSS (attacker inject `<script>`), script đó không thể đọc token
- localStorage hoàn toàn accessible bằng JS → XSS là mối đe dọa trực tiếp

**HttpOnly cookie bảo vệ khỏi:** XSS (Cross-Site Scripting)

**HttpOnly cookie KHÔNG bảo vệ khỏi:** CSRF (Cross-Site Request Forgery)
- CSRF là tấn công lợi dụng browser **tự động gửi cookie** khi request tới domain đó
- httpOnly chỉ ẩn cookie khỏi JS, không ngăn browser gửi cookie trong request

**CSRF là gì:**
Attacker tạo trang web chứa form ẩn tự submit tới `tourgo.com/api/users/update`. Nếu victim đang đăng nhập tourgo.com, browser tự gửi cookie → request được xác thực.

**Cách chống CSRF trong project:**
Em dùng `sameSite: 'Strict'` ở production — cookie chỉ được gửi khi request xuất phát từ cùng origin, chặn CSRF hoàn toàn.

---

## ⚡ NHÓM 4 — Real-time & Performance

### Câu 14 — Socket.IO Architecture

**Trả lời:**

Socket.IO trong project dùng cho:
- **Chat user ↔ admin** realtime
- **Thông báo tin nhắn mới**
- **Theo dõi số người đang xem tour** (`usersWatchingProduct`)
- **Trạng thái online/offline** của user

**Khi server restart:**
Tất cả socket connection bị ngắt. Client Socket.IO có cơ chế **auto-reconnect** built-in (thử kết nối lại sau vài giây). Tin nhắn đã gửi được lưu trong MongoDB → khi reconnect, client load lại lịch sử, không mất dữ liệu.

**Vấn đề với 2 server song song:**
Socket.IO dùng in-memory map (`connectedUsers`) để lưu `userId → socketId`. Nếu user A kết nối vào Server 1, admin gửi message từ Server 2 → Server 2 không có socket của user A → **tin nhắn không đến**.

**Giải pháp:** Dùng **Redis Adapter** cho Socket.IO. Redis làm pub/sub broker — khi Server 2 emit event, Redis broadcast đến tất cả server, Server 1 nhận và forward đến đúng socket của user A.

---

### Câu 15 — Bundle Size & Duplicate Libraries

**Trả lời:**

Em dùng 3 thư viện date vì:
- **moment**: Ant Design DatePicker yêu cầu moment (phiên bản cũ của AntD)
- **dayjs**: Các component AntD mới khuyến nghị dayjs để thay thế moment (nhẹ hơn 10x)
- **date-fns**: Em dùng ở một vài chỗ vì API functional tiện hơn

**Ảnh hưởng bundle size:**
- `moment`: ~300KB (rất nặng, include cả timezone data)
- `dayjs`: ~7KB
- `date-fns`: ~13KB nếu tree-shake đúng

Dùng đồng thời gây bundle nặng không cần thiết.

**Tree shaking:**
Là kỹ thuật của bundler (Vite/Webpack) tự động loại bỏ code không dùng đến. `date-fns` hỗ trợ tree shaking tốt (`import { format } from 'date-fns'` chỉ bundle hàm `format`). Moment thì không — import bất kỳ thứ gì cũng kéo toàn bộ thư viện.

**Nếu làm lại:** Chỉ dùng **dayjs** cho toàn bộ project — nhẹ, API tương tự moment, AntD hỗ trợ tốt.

---

### Câu 16 — Database Query Optimization

**Trả lời:**

Trong `product.service.js`, `getAllProduct()` hiện tại:
```js
const products = await Product.find({});  // lấy TẤT CẢ
const activeProducts = products
    .filter(product => product.departureSchedules.some(s => s.departureDate >= today))
```

**Vấn đề khi có 10.000 tour:**
- MongoDB trả về 10.000 documents về Node.js memory
- JavaScript filter toàn bộ trên server
- Tốn RAM, tốn network, chậm

**Giải pháp đúng:** Filter ngay trong query MongoDB:
```js
const products = await Product.find({
  'departureSchedules.departureDate': { $gte: new Date() }
});
```
MongoDB filter trước khi gửi dữ liệu về → chỉ trả về những tour cần thiết.

**Index trong MongoDB:**
Index là cấu trúc dữ liệu phụ (B-tree) giúp MongoDB tìm kiếm nhanh mà không cần full scan. Giống như mục lục của sách.

Trong project, em có TTL index trên `refreshToken.expiresAt` để tự xóa token hết hạn. Để tối ưu, em nên thêm index trên `product.destination` (hay được search) và `departureSchedules.departureDate`.

---

## 🤖 NHÓM 5 — AI & Recommendation Engine

### Câu 17 — Thuật toán Recommendation

**Trả lời:**

Từ code `recommendation.service.js`, điểm số của mỗi tour:
```
score = destinationCount[tour.destination] × 3
      + categoryCount[catName] × 2
      + transportCount[t] × 1
      + price_similarity_bonus (0, 1, hoặc 2)
```

**Tại sao trọng số đó:**
- **Điểm đến × 3:** Khi người ta đã đặt tour Đà Nẵng, khả năng cao họ muốn tour Đà Nẵng tiếp theo. Điểm đến là yếu tố quyết định nhất khi chọn tour du lịch.
- **Danh mục × 2:** Người thích "tour biển" thường vẫn thích tour biển. Quan trọng nhưng ít quyết định hơn địa điểm cụ thể.
- **Phương tiện × 1:** Ít ảnh hưởng nhất — người dùng thường linh hoạt về phương tiện.

Trọng số này được chọn dựa trên **domain knowledge** về hành vi đặt tour, không có thực nghiệm A/B testing. Đây là điểm em thừa nhận — trong production cần thu thập data và tune trọng số dựa trên conversion rate thực tế.

**Phân loại:** Đây là **Content-Based Filtering** — gợi ý dựa trên đặc điểm của tour mà user đã tương tác (destination, category, transport), không phải dựa trên hành vi của user khác.

---

### Câu 18 — Cold Start Problem

**Trả lời:**

**Cold Start Problem:** Khi user mới chưa có lịch sử tương tác, hệ thống không biết sở thích của họ → không thể gợi ý cá nhân hóa.

**Giải pháp hiện tại (random):** Không tốt — user thấy tour ngẫu nhiên không liên quan, trải nghiệm kém.

**Các giải pháp tốt hơn em biết:**

1. **Popularity-based:** Gợi ý các tour được đặt nhiều nhất / đánh giá cao nhất → đơn giản nhưng hiệu quả, ai cũng thấy tour phổ biến trước
2. **Demographic-based:** Hỏi user về sở thích khi đăng ký (điểm đến yêu thích, ngân sách) → dùng thông tin đó để filter
3. **Trending:** Gợi ý tour có lịch khởi hành sắp tới, còn nhiều chỗ
4. **Hybrid:** Kết hợp popularity cho user mới, chuyển sang content-based khi có đủ lịch sử

Nếu có thêm thời gian, em sẽ thay random bằng popularity-based — lấy top 8 tour được đặt nhiều nhất trong 30 ngày gần nhất.

---

### Câu 19 — AI Dependency & Fallback

**Trả lời:**

Trong `recommendation.service.js`, phần gọi Groq được bọc trong try-catch:
```js
try {
    const completion = await groq.chat.completions.create({...});
    message = completion.choices[0].message.content;
} catch (error) {
    // Fallback nếu Groq lỗi
    message = hasHistory
        ? "Dựa trên lịch sử của bạn, chúng tôi gợi ý những tour phù hợp nhất!"
        : "Những tour đang được yêu thích nhất hiện nay!";
}
```

**Graceful degradation đã có:** Nếu Groq timeout hoặc lỗi, user vẫn thấy danh sách tour gợi ý bình thường, chỉ câu mô tả là fallback text. **Tính năng cốt lõi không bị ảnh hưởng.**

**Chi phí API khi scale:**
Mỗi user load trang home có thể trigger 1 Groq API call. Nếu có 10.000 user active/ngày, chi phí tăng đáng kể. Giải pháp: **cache** kết quả gợi ý trong Redis với TTL 1-2 giờ, chỉ gọi lại khi cache hết hạn hoặc user có hành vi mới.

---

## 💳 NHÓM 6 — Payment & Business Logic

### Câu 20 — Payment Callback & Idempotency

**Trả lời:**

**Nếu server crash khi xử lý callback:**
Đơn hàng ở trạng thái `pending` (chưa được confirm). VNPay/Momo sẽ **retry callback** sau vài phút. Khi server restart và nhận retry, đơn hàng mới được cập nhật thành `success`.

**Nếu VNPay gọi callback 2 lần:**
Đây là rủi ro **double-confirm** — đơn hàng bị xử lý 2 lần (ví dụ: trừ tiền 2 lần, gửi email 2 lần).

**Idempotency** có nghĩa là: xử lý cùng 1 request nhiều lần cho kết quả giống xử lý 1 lần.

**Trong project hiện tại:** Em chưa implement idempotency hoàn chỉnh. Giải pháp đúng là kiểm tra trạng thái đơn hàng trước khi xử lý:
```js
const payment = await Payment.findById(paymentId);
if (payment.paymentStatus !== 'pending') return; // Đã xử lý rồi, bỏ qua
// Mới tiến hành cập nhật
```
Lệnh này đảm bảo callback lần 2 không có tác dụng vì status đã không còn là `pending`.

---

### Câu 21 — Flash Sale & Race Condition

**Trả lời:**

**Giá flash sale được áp dụng tại:** `cart.service.js` khi user thêm tour vào giỏ:
```js
const flashSale = await FlashSale.findOne({ productId });
if (flashSale) {
    totalItemPrice = totalItemPrice * (1 - flashSale.discount / 100);
}
```
Giá được **snapshot vào cart item** — nên dù flash sale hết hạn sau đó, giá trong giỏ không thay đổi.

**Nếu flash sale hết hạn khi đang checkout:**
Với cơ chế snapshot hiện tại, user vẫn thanh toán với giá flash sale đã được snapshot. Đây có thể là intentional design (giữ giá đã hiển thị cho user) hoặc là lỗi tùy quan điểm nghiệp vụ.

**Kiểm tra phía server:** Em có kiểm tra flashSale tại thời điểm thêm vào giỏ, nhưng chưa re-validate tại thời điểm thanh toán. Trong production, nên thêm bước validate lại giá lúc checkout và thông báo user nếu giá thay đổi.

---

## 🧪 NHÓM 7 — Testing, Deployment & Câu Hỏi Bẫy

### Câu 22 — Testing

**Trả lời thẳng thắn:**

Em chưa viết unit test hay integration test cho project này. Coverage = 0%.

**Cách em đảm bảo quality:**
- Test thủ công từng tính năng sau mỗi lần thêm
- Dùng Postman để test tất cả API endpoints
- Frontend test trực tiếp trên browser

**Nếu có thêm thời gian, em sẽ test theo thứ tự ưu tiên:**
1. **Thanh toán** — quan trọng nhất về business
2. **Authentication** (login, JWT, refresh) — security critical
3. **Cart service** — logic phức tạp nhất (race condition)
4. **Recommendation engine** — logic scoring

**Phân biệt 3 loại test:**
- **Unit test:** Test 1 hàm riêng lẻ, mock hết dependencies. Ví dụ: test `hashToken()` trả về đúng SHA-256
- **Integration test:** Test nhiều component phối hợp, kết nối DB thật. Ví dụ: POST `/api/cart/create` thực sự giảm `seatsAvailable` trong DB
- **E2E test (end-to-end):** Simulate user thao tác trên browser thật (dùng Playwright/Cypress). Ví dụ: đăng nhập → thêm tour vào giỏ → checkout → xác nhận email

---

### Câu 23 — Horizontal Scaling (2 server song song)

**Trả lời:**

**JWT — Hoạt động tốt:** JWT là stateless, secret key lưu trong env (giống nhau ở cả 2 server). Server nào cũng verify được token của server kia.

**Socket.IO — Không hoạt động:** Dùng in-memory `connectedUsers` map. User kết nối server 1, tin nhắn từ server 2 không reach được. **Cần Redis Adapter.**

**Cron Job — Chạy trùng:** Cả 2 server chạy cron mỗi phút → cùng query và xử lý cùng cart items → hoàn trả ghế 2 lần. **Cần distributed lock (Redis) hoặc chỉ chạy cron trên 1 server designated.**

**Refresh Token DB — Hoạt động tốt:** Cả 2 server đều query cùng MongoDB → consistent.

**Tóm lại:** Với kiến trúc hiện tại, chỉ cần thêm **Redis** để giải quyết cả Socket.IO lẫn cron job conflict khi scale horizontal.

---

### Câu 24 — Error Handling & Logging

**Trả lời:**

**Xử lý lỗi không mong đợi:** Em dùng `asyncHandler` wrapper bọc tất cả controller:
```js
const asyncHandler = (fn) => (req, res, next) => fn(req, res, next).catch(next);
```
Mọi lỗi uncaught đều được chuyển đến Express error middleware, trả về response JSON thống nhất thông qua `error.response` class.

**Nếu MongoDB mất kết nối:** Request sẽ timeout hoặc Mongoose throw `MongooseError`. `asyncHandler` bắt và trả về 500 với message "Internal Server Error".

**Logging:** Hiện tại em dùng `console.log/error` — không có structured logging. Trong production cần:
- **Winston** hoặc **Pino** để structured logging (JSON format)
- Phân cấp log level: info, warn, error
- Lưu log ra file hoặc gửi đến service như Datadog/CloudWatch

---

### Câu 25 — API Design

**Trả lời:**

**Tại sao dùng `POST /search` thay vì `GET /search`:**
Tìm kiếm tour nhận body JSON phức tạp:
```json
{ "destination": "Đà Nẵng", "date": ["2026-06-01", "2026-06-30"], "guests": "3-5" }
```
Theo HTTP spec, `GET` không nên có body (nhiều proxy/server bỏ qua body của GET). Dùng `POST` đảm bảo body được gửi an toàn.

**Đúng theo REST:** Thực ra có thể dùng `GET /search?destination=...&dateFrom=...` với query params. Đây là cách RESTful chuẩn hơn vì search là read-only operation. Em đã chọn POST cho tiện xử lý phức tạp — đây là trade-off được chấp nhận nhưng không "pure REST".

**API Versioning:** Em chưa làm `/api/v1/`. Nếu sau này thay đổi cấu trúc response, tất cả client hiện tại bị break. Versioning cho phép duy trì `/v1/` trong khi phát triển `/v2/`. Với đồ án tốt nghiệp, đây không phải yêu cầu bắt buộc nhưng là best practice trong production.

---

### Câu 26 — Security Headers & XSS

**Trả lời:**

**Security headers hiện tại:** Em chưa thêm headers như CSP, HSTS, X-Frame-Options. Trong production cần dùng thư viện **Helmet.js** cho Express:
```js
app.use(helmet()); // Tự động thêm 14 security headers
```

**XSS trong blog với `dangerouslySetInnerHTML`:**
Blog dùng TinyMCE editor — content là HTML. Để hiển thị, em dùng:
```jsx
<div dangerouslySetInnerHTML={{ __html: blog.content }} />
```
Đây là rủi ro XSS nếu attacker inject `<script>` vào nội dung blog. **Fix:** Sanitize HTML trước khi lưu DB bằng thư viện **DOMPurify**:
```js
const clean = DOMPurify.sanitize(htmlContent);
```
DOMPurify loại bỏ tags nguy hiểm (`<script>`, `onload`, `onerror`) nhưng giữ lại HTML hợp lệ như `<b>`, `<p>`, `<img>`.

---

### Câu 27 — Câu hỏi mở rộng

**Trả lời:**

**Nếu làm lại, em sẽ thay đổi:**

1. **MongoDB Transaction** cho cart và payment — tránh race condition oversell ngay từ đầu
2. **Chỉ dùng 1 thư viện date (dayjs)** — tránh bundle nặng
3. **Viết test cho payment service** ngay từ đầu — refactor sau rất đau
4. **API versioning** từ đầu — không mất công migrate sau

**Technical debt lớn nhất:**
Race condition trong giữ chỗ (`cart.service.js` không dùng atomic `$inc`). Nếu có 2 user cùng đặt tour cuối cùng, hệ thống có thể oversell. Trong môi trường demo ít concurrent users thì ổn, nhưng đây sẽ là vấn đề nghiêm trọng trong production.

**Tính năng tự hào nhất về kỹ thuật:**
Hệ thống **JWT bảo mật** — refresh token rotation với SHA-256 hash lưu DB, 3 secret keys riêng biệt cho access/refresh/reset, httpOnly cookie, algorithm whitelist chống confusion attack. Đây là implementation đúng chuẩn industry mà nhiều hệ thống thực tế cũng làm tương tự.

**Nếu có thêm 3 tháng:**
1. Thêm unit test và integration test (ưu tiên payment và cart)
2. Fix race condition bằng MongoDB atomic operations
3. Thêm Redis cho Socket.IO multi-server và caching recommendation
4. Sanitize HTML trong blog bằng DOMPurify
5. Thêm Helmet.js cho security headers
6. Optimize `getAllProduct` query — filter trong MongoDB thay vì JavaScript

---

## 📌 Tóm Tắt Điểm Cần Nhớ Khi Bảo Vệ

| Câu | Điểm mấu chốt |
|-----|---------------|
| 1 | MongoDB vì embedded document phù hợp với tour có nhiều lịch trình |
| 5 | **Thừa nhận race condition**, nêu giải pháp `$inc` atomic |
| 9 | JWT stateless = không DB lookup mỗi request, phù hợp Socket.IO |
| 10 | Rotation: dùng 1 lần, xóa ngay, detect reuse = xóa tất cả session |
| 17 | Content-Based Filtering, trọng số theo domain knowledge |
| 20 | **Thừa nhận chưa có idempotency**, nêu giải pháp check status trước |
| 22 | **Thừa nhận không có test**, nêu thứ tự ưu tiên nếu có thời gian |
| 23 | JWT OK, Socket.IO cần Redis adapter, Cron cần distributed lock |
| 26 | Blog cần DOMPurify, cần Helmet.js — **biết vấn đề và giải pháp** |

---

*"Với những điểm chưa làm được, em biết vấn đề là gì và giải pháp là gì — đó là quan trọng nhất."*
