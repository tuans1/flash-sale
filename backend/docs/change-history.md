# Lịch sử thay đổi

Tài liệu này chỉ ghi các thay đổi implementation có ý nghĩa đã được xác minh
từ code thực tế. Không dùng để thay thế implementation roadmap, release note
hoặc nhật ký mọi commit.

## Quy tắc chung

- Entry mới nhất luôn nằm ở cuối file.
- Chỉ ghi thay đổi `BREAKING`, `SIGNIFICANT` hoặc `MINOR`.
- Dùng định dạng: `[YYYY-MM-DD] CATEGORY - Short Description`.
- Ghi implementation phase khi áp dụng được.
- Không ghi formatting, typo fix hoặc thay đổi internal quá nhỏ.
- Không suy đoán kết quả test hoặc migration action.
- Không sửa các entry lịch sử không liên quan.

## Mức độ thay đổi

### BREAKING

Dùng cho thay đổi không tương thích ngược. Entry phải gồm:

```md
[YYYY-MM-DD] BREAKING - Short Description

- Phase: Phase N, nếu áp dụng
- Summary:
- Previous Behavior:
- New Behavior:
- Reason:
- File/folder Impact:
- Migration / Follow-up Actions:
- Verification: các lệnh hoặc kiểm thử đã chạy thực tế; ghi rõ nếu chưa xác minh
```

### SIGNIFICANT

Dùng cho feature quan trọng, architectural change hoặc technical improvement
có ý nghĩa. Entry phải gồm:

```md
[YYYY-MM-DD] SIGNIFICANT - Short Description

- Phase: Phase N, nếu áp dụng
- Summary:
- Changes:
- Technical Decisions:
- File/folder Impact:
- Follow-up Actions: nếu có
- Verification: các lệnh hoặc kiểm thử đã chạy thực tế; ghi rõ nếu chưa xác minh
```

### MINOR

Dùng cho bug fix nhỏ hoặc refactor đơn giản, tối đa 1-3 bullet:

```md
[YYYY-MM-DD] MINOR - Short Description

- Phase: Phase N, nếu áp dụng
- Change/impact:
- Verification:
```

## Mục ghi

Chưa có implementation change nào được ghi. Hệ thống backend hiện vẫn ở giai
đoạn scaffold và planning.
