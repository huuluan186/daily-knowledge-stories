# Curio — Những kiến thức thú vị mỗi ngày

Ứng dụng web cục bộ nhẹ (thuần Node.js, không cần cài thư viện ngoài) để đọc, lưu trữ lịch sử, tổng hợp và xem sơ đồ cây các câu chuyện kiến thức thú vị mỗi ngày.

## Tính năng chính
- **Bài mới nhất:** Đọc bài học mới theo bố cục gọn gàng, tự động cập nhật trực tiếp qua SSE khi có bài mới, hỗ trợ đánh dấu yêu thích và ghi chú cá nhân.
- **Lịch sử câu chuyện:** Tìm kiếm nhanh (phím `/`), lọc theo lĩnh vực, từ khóa `#tag` và danh sách yêu thích.
- **Tổng hợp:** Theo dõi độ phủ 10 nhóm lĩnh vực, từ khóa nổi bật và bảng tóm tắt nhanh từng câu chuyện.
- **Sơ đồ cây câu chuyện:** Hiển thị cây tương tác SVG nối `Curio → Lĩnh vực → Câu chuyện → Nhánh mở rộng` cùng các liên kết liên quan.

## Chạy nhanh
- Trên Windows: nhấp đúp `start-web.bat`
- Hoặc chạy bằng lệnh:
  ```bash
  node server.js
  ```
- Mở trình duyệt tại `http://localhost:3456`.

## Dữ liệu & Kiểm thử
- Kho dữ liệu chính: `data/stories.json` (đồng bộ nhật ký ngắn tại `learned.md` qua `add-story.js`).
- Quy ước viết bài & hướng dẫn cho mọi AI agent (Antigravity, Claude, Codex, Cursor...): xem [AGENTS.md](./AGENTS.md).
- Chạy kiểm thử: `node test-app.js`
