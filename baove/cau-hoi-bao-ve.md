### Câu 1 — Lựa chọn cơ sở dữ liệu

> Em chọn **MongoDB** thay vì PostgreSQL/MySQL cho hệ thống đặt tour.
>
> - Tại sao NoSQL phù hợp hơn SQL ở đây?
> - Nếu giảng viên phản bác: _"Dữ liệu tour có quan hệ rõ ràng: user → payment → tour, SQL rõ ràng và ACID hơn"_ — em trả lời thế nào?
> - Em đã cân nhắc những điểm yếu nào của MongoDB khi thiết kế?

---

### Câu 2 — Kiến trúc MVC + Service Layer

> Em dùng kiến trúc **Controller → Service → Model**.
>
> - Sự khác biệt giữa Controller và Service trong project là gì?
> - Hãy trace một luồng cụ thể: từ khi user bấm "Đặt tour" đến khi dữ liệu được lưu vào DB, qua những file nào, hàm nào?
> - Tại sao không gộp logic vào Controller cho đơn giản?

---

### Câu 3 — State Management

> Em dùng **Context API** thay vì Redux hay Zustand.
>
> - Ưu và nhược điểm của Context API so với Redux?
> - Re-render không cần thiết trong Context API là vấn đề gì? Em có gặp không?
> - Nếu project scale lên gấp 10 lần tính năng, em có giữ Context API không?

---

### Câu 4 — Embedded Document vs Reference

> Trong MongoDB, em nhúng `departureSchedules` **trực tiếp vào document `product`** thay vì tách thành collection riêng.
>
> - Ưu và nhược điểm của embedded document?
> - Nếu một tour có **500 lịch trình** thì document size tăng như thế nào? MongoDB có giới hạn gì không?
> - Khi nào nên dùng reference (`$ref`) thay vì embedded?

---

## 🗄️ NHÓM 2 — Database & Logic Nghiệp Vụ

### Câu 5 — Race Condition giữ chỗ

> Em có cơ chế **giữ chỗ 5 phút** khi thêm tour vào giỏ hàng.
>
> - Nếu **1000 người cùng lúc** đặt tour chỉ còn 1 chỗ, hệ thống xử lý thế nào?
> - Em có thể bị **oversell** (bán quá số chỗ) trong trường hợp nào?
> - MongoDB có hỗ trợ **transaction** không? Em có dùng không? Nếu không, tại sao?
> - Giải pháp chuẩn cho bài toán này là gì? (gợi ý: optimistic locking, `$inc` atomic)

---

### Câu 6 — Price Snapshot

> Em lưu `priceSnapshot` trong cart item thay vì reference đến giá gốc của tour.
>
> - Tại sao cần làm vậy?
> - Điều gì xảy ra nếu không có snapshot và admin đổi giá tour lúc user đang checkout?
> - Đây là pattern tên gì trong thiết kế hệ thống e-commerce?

---

### Câu 7 — Cron Job & Scalability

> Em dùng **cron job chạy mỗi 1 phút** để giải phóng chỗ ngồi hết TTL.
>
> - Nếu hệ thống có **100.000 cart item** đang active, query này có vấn đề gì không?
> - Nếu deploy **2 server song song**, cron job có chạy trùng không? Gây ra điều gì?
> - MongoDB có tính năng nào thay thế cron job cho bài toán TTL không? (gợi ý: TTL Index)

---

### Câu 8 — Coupon & Concurrency

> Khi nhiều user cùng apply một coupon có `quantity = 1`:
>
> - Liệu có tình huống cả 2 user đều dùng được coupon đó không?
> - Em xử lý vấn đề này như thế nào trong code?
> - Nếu chưa xử lý, giải pháp đúng là gì?

---

## 🔐 NHÓM 3 — Bảo Mật & Authentication

### Câu 9 — JWT vs Session

> Tại sao em chọn **JWT** thay vì session truyền thống?
>
> - Nhược điểm lớn nhất của JWT là gì?
> - Nếu token bị đánh cắp, em có thể thu hồi ngay lập tức không? Tại sao?
> - Giải thích sự khác biệt giữa **access token** và **refresh token** trong project.

---

### Câu 10 — Refresh Token Rotation

> Giải thích **Refresh Token Rotation** trong project của em hoạt động từng bước:
>
> 1. User gọi `/refresh-token`
> 2. Server xử lý như thế nào?
> 3. Token cũ bị làm gì?
> 4. Nếu attacker đánh cắp refresh token và **dùng trước** người dùng thật, hệ thống phát hiện và phản ứng thế nào?

---

### Câu 11 — Hash Token trong DB

> Em lưu **SHA-256 hash** của refresh token thay vì raw token trong database.
>
> - Tại sao không lưu raw token?
> - Điều này bảo vệ khỏi tấn công nào cụ thể?
> - Attacker có DB dump có thể làm gì và không thể làm gì?

---

### Câu 12 — Algorithm Confusion Attack

> Em đã từng có lỗ hổng **decode-before-verify** trong `verifyToken()`.
>
> - Giải thích lỗ hổng đó là gì?
> - **Algorithm confusion attack** (HS256 vs RS256) là gì?
> - Em đã fix như thế nào? Tại sao chỉ whitelist `algorithms: ['HS256']` là đủ?

---

### Câu 13 — HttpOnly Cookie

> Em lưu token trong **httpOnly cookie** thay vì localStorage.
>
> - Tại sao httpOnly cookie an toàn hơn localStorage?
> - httpOnly cookie bảo vệ khỏi tấn công nào? Không bảo vệ khỏi tấn công nào?
> - **CSRF attack** là gì? HttpOnly cookie có giúp chống CSRF không?

---

## ⚡ NHÓM 4 — Real-time & Performance

### Câu 14 — Socket.IO Architecture

> Em dùng **Socket.IO** cho tính năng chat và thông báo.
>
> - Khi server restart, socket connections xử lý thế nào?
> - User đang chat có bị mất tin nhắn không?
> - Nếu deploy **2 server song song** (load balancing), Socket.IO có hoạt động đúng không? Tại sao? Giải pháp là gì? (gợi ý: Redis adapter)

---

### Câu 15 — Bundle Size & Duplicate Libraries

> Em dùng đồng thời **`moment`**, **`dayjs`**, và **`date-fns`** trong frontend.
>
> - Tại sao lại dùng 3 thư viện date khác nhau?
> - Điều này ảnh hưởng gì đến **bundle size** và performance?
> - Em có biết **tree shaking** là gì không? Áp dụng vào đây như thế nào?

---

### Câu 16 — Database Query Optimization

> Trong `getAllProduct()`, em `Product.find({})` lấy **tất cả tour** rồi filter bằng JavaScript.
>
> - Vấn đề gì xảy ra khi có **10.000 tour** trong DB?
> - Em nên làm gì thay thế?
> - **Index trong MongoDB** là gì? Em có dùng index ở đâu không?

---

## 🤖 NHÓM 5 — AI & Recommendation Engine

### Câu 17 — Thuật toán Recommendation

> Giải thích chi tiết thuật toán gợi ý tour của em:
>
> - Tại sao **điểm đến** được trọng số x3, **danh mục** x2, **phương tiện** x1?
> - Cơ sở nào để quyết định trọng số này? Có bằng chứng thực nghiệm không?
> - Đây có phải là **Collaborative Filtering** hay **Content-Based Filtering**? Hay cái gì khác?

---

### Câu 18 — Cold Start Problem

> Khi người dùng mới chưa có lịch sử, em gợi ý tour **ngẫu nhiên**.
>
> - Đây có phải giải pháp tốt không?
> - **Cold Start Problem** là gì trong hệ thống recommendation?
> - Em biết những cách nào khác để xử lý cold start? (gợi ý: popularity-based, demographic-based)

---

### Câu 19 — AI Dependency & Fallback

> Em dùng **Groq LLaMA** để sinh câu mô tả gợi ý.
>
> - Nếu API Groq **timeout** hoặc lỗi, luồng xử lý thế nào?
> - User có bị ảnh hưởng không? Em xử lý graceful degradation chưa?
> - Chi phí gọi API AI có ảnh hưởng đến khả năng scale không?

---

## 💳 NHÓM 6 — Payment & Business Logic

### Câu 20 — Payment Callback & Idempotency

> Thanh toán VNPay/Momo dùng **callback URL** để thông báo kết quả.
>
> - Nếu server **crash** giữa chừng khi xử lý callback, đơn hàng ở trạng thái gì?
> - Nếu VNPay gọi callback **2 lần** cho cùng 1 đơn hàng, có bị **double-confirm** không?
> - **Idempotency** trong xử lý payment là gì? Em đã áp dụng chưa?

---

### Câu 21 — Flash Sale & Race Condition

> Khi flash sale bắt đầu và **1000 user** cùng lúc đặt tour giảm giá:
>
> - Giá flash sale được áp dụng ở đâu trong luồng thanh toán?
> - Nếu flash sale hết hạn **trong khi** user đang checkout, giá tính thế nào?
> - Em có kiểm tra thời hạn flash sale ở phía server không?

---

## 🧪 NHÓM 7 — Testing, Deployment & Câu Hỏi Bẫy

### Câu 22 — Testing

> _"Em có **unit test** và **integration test** không? Coverage bao nhiêu %?"_
>
> - Nếu không có test: làm sao em đảm bảo tính năng không bị regression khi sửa code?
> - Với project như thế này, em nên test những gì trước tiên?
> - Giải thích sự khác biệt giữa unit test, integration test, và e2e test.

---

### Câu 23 — Horizontal Scaling

> _"Nếu deploy lên production với **2 server chạy song song** (load balancing):"_
>
> - JWT có hoạt động đúng không? Tại sao? (so sánh với session-based auth)
> - Socket.IO có hoạt động đúng không? Vấn đề gì xảy ra?
> - Cron job có chạy trùng không? Gây hậu quả gì?
> - Em sẽ giải quyết từng vấn đề này như thế nào?

---

### Câu 24 — Error Handling & Logging

> - Em xử lý lỗi **không mong đợi** (uncaught exception) ở server như thế nào?
> - Nếu MongoDB connection bị mất, API trả về gì cho user?
> - Em có **logging** không? Log những gì? Lưu ở đâu?

---

### Câu 25 — API Design

> - Tại sao em dùng **POST** cho endpoint tìm kiếm tour (`POST /search`) thay vì `GET`?
> - **RESTful API** có nguyên tắc gì về việc dùng đúng HTTP method?
> - Versioning API (`/api/v1/`) có quan trọng không? Tại sao em không làm?

---

### Câu 26 — Security Headers & XSS

> - Ngoài httpOnly cookie và JWT, em có áp dụng **security header** nào không? (CSP, HSTS, X-Frame-Options)
> - **XSS attack** là gì? Em bảo vệ thế nào khi hiển thị nội dung blog (dùng `dangerouslySetInnerHTML`)?
> - TinyMCE editor cho phép user nhập HTML — điều này có rủi ro gì?

---

### Câu 27 — Câu hỏi mở rộng (Distinguish)

> _"Nếu phải làm lại từ đầu với kinh nghiệm bây giờ, em sẽ thay đổi gì trong kiến trúc?"_
>
> - Điểm nào em thấy là technical debt lớn nhất?
> - Tính năng nào em tự hào nhất về mặt kỹ thuật? Tại sao?
> - Nếu có thêm 3 tháng, em sẽ cải thiện gì?

---

---

## 💡 Tips Trả Lời

1. **Nếu không biết:** _"Em chưa implement nhưng biết giải pháp là X vì lý do Y"_ — tốt hơn im lặng
2. **Với câu hỏi trade-off:** Luôn nói rõ **ưu và nhược**, không chỉ một chiều
3. **Với câu hỏi scalability:** Thừa nhận giới hạn hiện tại và nêu hướng cải thiện
4. **Với câu về security:** Phân biệt rõ **mối đe dọa** (threat) và **giải pháp** (mitigation)
5. **Câu hỏi "tại sao":** Giải thích bằng **use case cụ thể**, không chỉ lý thuyết

---

_Tài liệu được tạo cho mục đích ôn tập bảo vệ đồ án tốt nghiệp_
