# Tài khoản và dữ liệu kiểm thử

Dữ liệu sẵn có đến từ [seed](../../prisma/seed/data.ts). Trên DB sạch, `db:seed` tạo 1.005 người dùng, 12 sản phẩm, 4 giỏ với 8 dòng hàng và 10 chiến dịch có tồn kho. Không seed đơn/lượt giữ; tạo chúng bằng API mua. Các ID cố định bên dưới giả định DB sạch. Nếu seed trên DB đã có cùng email, script giữ ID của hàng hiện hữu.

## Tài khoản

Tất cả tài khoản **đã có trong seed** dùng giá trị `SEED_PASSWORD` khai báo trong [dữ liệu seed](../../prisma/seed/data.ts). Đăng nhập bằng `POST /auth/login` với email và mật khẩu đó, lấy `accessToken` cho header `Authorization: Bearer …`. Xem [ví dụ PowerShell](./api-testing.md#đăng-ký-đăng-nhập-và-tra-cứu-người-dùng). Không dùng mật khẩu seed ngoài local/test.

| Tài khoản | Mục đích thử | Nguồn mật khẩu và cách lấy JWT |
| --- | --- | --- |
| `alice@flash-sale.test` | Luồng mua/xác nhận/hủy; chủ đơn trong ca kiểm tra quyền; có giỏ với ba sản phẩm đang hoạt động. | `SEED_PASSWORD`; đăng nhập. |
| `bob@flash-sale.test` | Người không sở hữu đơn của Alice; có sản phẩm `INACTIVE` trong giỏ. | `SEED_PASSWORD`; đăng nhập lấy JWT riêng. |
| `carol@flash-sale.test` | Người mua độc lập với Alice; có giỏ trống. | `SEED_PASSWORD`; đăng nhập. |
| `dave@flash-sale.test` | Mua không cần giỏ; DB không có giỏ cho Dave sau khi seed. | `SEED_PASSWORD`; đăng nhập. |
| `erin@flash-sale.test` | Dữ liệu giỏ với hàng miễn phí, hàng giá cao và số lượng 10; dùng thêm như người mua độc lập nếu cần. | `SEED_PASSWORD`; đăng nhập. |
| `loadtest-0001@flash-sale.test` đến `loadtest-1000@flash-sale.test` | 1.000 người mua độc lập, không có giỏ. Chỉ dùng cho bài tải hoặc chạy thử k6 với tập con. | `SEED_PASSWORD`; k6 đăng nhập tự động. |
| Email mới dạng `qa-register-<uuid>@example.test` | Ca đăng ký mới; dùng lại email đổi hoa/thường để thử trùng. Không có trong seed. | Người chạy tự chọn mật khẩu local hợp lệ, đăng ký bằng API và lấy JWT từ phản hồi, sau đó thử đăng nhập lại. |

## Sản phẩm

ID có dạng `20000000-0000-4000-8000-0000000000NN`, thay `NN` bằng số hai chữ số. Dưới đây là giá niêm yết trong DB; API chiến dịch trả `salePrice`, không trả giá niêm yết.

| NN | Sản phẩm | Trạng thái | Giá niêm yết |
| --- | --- | --- | --- |
| 01 | Sony WH-1000XM5 | `ACTIVE` | `399.99` |
| 02 | AirPods Pro thế hệ 2 | `ACTIVE` | `249.00` |
| 03 | Anker PowerCore 10000 | `ACTIVE` | `25.99` |
| 04 | Logitech MX Master 3S | `ACTIVE` | `99.99` |
| 05 | Samsung 990 PRO 2TB | `ACTIVE` | `169.99` |
| 06 | Nintendo Switch OLED | `ACTIVE` | `349.99` |
| 07 | Cà phê Trung Nguyên G7 | `ACTIVE` | `12.50` |
| 08 | MacBook Pro M4 Max | `ACTIVE` | `3999.00` |
| 09 | Cáp USB-C 1m, `description = NULL` | `ACTIVE` | `9.99` |
| 10 | Túi Flash Sale Tote Bag miễn phí | `ACTIVE` | `0.00` |
| 11 | Xiaomi Mi Band 7 | `INACTIVE` | `39.99` |
| 12 | Dyson V15 Detect | `INACTIVE` | `749.99` |

## Chiến dịch và tồn kho lúc seed

ID có dạng `30000000-0000-4000-8000-0000000000NN`. Tất cả dùng sản phẩm `01`, giá `199.99`, trừ chiến dịch `07` dùng sản phẩm `11`, giá `19.99`. Các mốc là 00:00 UTC ngày 1/1 của năm ghi trong bảng, với mốc cuối không bao gồm. Sau khi tạo, khả dụng bằng tổng, đang giữ và đã bán đều bằng 0.

| NN | Tên trong DB | Trạng thái | Cửa sổ UTC | Tổng tồn | Giới hạn/user | Dùng để thử |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | Active sale | `ACTIVE` | 2020–2099 | 100 | 2 | Mua thường, hạn mức, k6 1.000 người. |
| 02 | Low stock sale | `ACTIVE` | 2020–2099 | 3 | 5 | Thiếu tồn, hủy, hết hạn và cache với thay đổi nhìn thấy ngay. |
| 03 | Empty inventory sale | `ACTIVE` | 2020–2099 | 0 | 2 | Hết hàng, tái sử dụng khóa sau lần mua thất bại. |
| 04 | Scheduled sale | `SCHEDULED` | 2099–2100 | 100 | 2 | Từ chối do không `ACTIVE`. |
| 05 | Ended sale | `ENDED` | 2019–2020 | 100 | 2 | Trạng thái đã kết thúc. |
| 06 | Cancelled sale | `CANCELLED` | 2020–2099 | 100 | 2 | Từ chối dù còn trong cửa sổ thời gian. |
| 07 | Inactive product sale | `ACTIVE` | 2020–2099 | 100 | 2 | Sản phẩm bị vô hiệu hóa. |
| 08 | Active status before start | `ACTIVE` | 2099–2100 | 100 | 2 | Chưa đến `startAt` dù `ACTIVE`. |
| 09 | Active status after end | `ACTIVE` | 2019–2020 | 100 | 2 | Qua `endAt` dù `ACTIVE`. |
| 10 | Draft sale | `DRAFT` | 2020–2099 | 100 | 2 | Từ chối bản nháp. |

## Cô lập các ca

- Ca chỉ đọc, input không hợp lệ và chiến dịch không đủ điều kiện có thể dùng chung fixture. Dùng email mới cho ca đăng ký, khóa idempotency mới cho mỗi ý định mua, giữ nguyên khóa khi thử retry.
- Ca xác nhận, hủy và hết hạn cần **đơn mới riêng**. Để chứng minh trả tồn, mua đủ 3 đơn vị chiến dịch `02`, kiểm tra còn 0, sau đó hủy hoặc để hết hạn **trong hai lần chạy riêng**. Dùng người khác hoặc reset khi ca trước đã chiếm hạn mức hay tồn; `db:seed` thông thường không dọn các đơn/lượt giữ cũ.
- Dành riêng chiến dịch `01` cho bài tải trong lúc chạy k6. `loadtest:reset` chỉ làm sạch đơn và tồn kho của chiến dịch `01`, không phục hồi cấu hình chiến dịch khác. Các ca tranh chấp nhỏ và lỗi giả lập nên dùng fixture tự tạo trong [e2e hiện có](../../test/orders.e2e-spec.ts).
- Không có seed dành riêng cho đơn quá hạn hoặc bộ fixture riêng cho từng ca. Có thể mua rồi chờ 15 phút, hoặc chỉnh hạn của đúng một lượt giữ test theo [quy trình chuẩn bị](./seed-and-reset.md#chuẩn-bị-lượt-giữ-quá-hạn-tùy-chọn).
