# Tín hiệu cổ phiếu VN (tham khảo cá nhân)

- `index.html`: bảng tín hiệu Mua/Theo dõi/Bán cho VN30, HNX30 hoặc danh sách tự chọn. Trình duyệt tự lấy giá (VNDirect, VPS), cập nhật 15 giây/lần trong giờ giao dịch.
- `paper.html`: tài khoản giao dịch ảo 100 triệu do bot tự mua bán.
- `engine.js`: bộ tính chỉ báo và chấm điểm, dùng chung cho web và bot.
- `bot.js`: bot giao dịch ảo, chạy bằng GitHub Actions (`.github/workflows/bot.yml`) mỗi ~15 phút trong giờ giao dịch, lưu trạng thái ở `data/paper.json`.

Không phải tư vấn đầu tư. Không kết nối tài khoản chứng khoán thật.
