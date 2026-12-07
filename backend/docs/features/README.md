# Feature documentation

Bộ tài liệu này giải thích từng feature theo góc cách hệ thống nhận request, thay đổi dữ liệu và xử lý lỗi. Mục tiêu là giúp đọc code có được một bức tranh end-to-end thay vì chỉ hiểu từng controller hoặc service.

- [Authentication](./authentication.md)
- [Xem flash sale](./flash-sale-read.md)
- [Mua flash sale](./flash-sale-purchase.md)
- [Quản lý lifecycle order](./order-lifecycle.md)
- [Hết hạn reservation](./reservation-expiration.md)

Khi đọc, nên bắt đầu bằng request entry point, sau đó theo service -> PostgreSQL -> response. Redis chỉ được xem là lớp tối ưu hoặc giới hạn truy cập; PostgreSQL vẫn là nguồn dữ liệu quyết định tính đúng đắn.
