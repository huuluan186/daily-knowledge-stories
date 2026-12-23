# Quy ước Hệ thống & Hướng dẫn dành cho AI Agent (`Curio`)

Tài liệu này là nguồn quy ước chung cho mọi trợ lý AI (Antigravity, Claude, Codex, Cursor...) khi làm việc với dự án **Curio — Những kiến thức thú vị mỗi ngày** (`D:\daily-knowledge-stories`). Mọi agent cần đọc kỹ file này trước khi viết bài học mới hoặc chỉnh sửa mã nguồn.

---

## 1. Mục tiêu dự án
Mỗi ngày mang đến cho người dùng **một câu chuyện hoặc kiến thức có thật, ít người biết nhưng đáng nhớ** (không giới hạn lĩnh vực hay thời đại), hiển thị trực tiếp lên trang web cục bộ tại `http://localhost:3456` để người dùng đọc, lưu lịch sử, xem bảng tổng hợp và theo dõi sơ đồ cây kiến thức.

---

## 2. Kiến trúc & Cơ sở dữ liệu
Dự án cố ý **không dùng framework hay cơ sở dữ liệu nặng** (không cần `npm install`, chỉ dùng Node.js chuẩn):

- `D:\daily-knowledge-stories\data\stories.json` — **Kho dữ liệu chính (Single Source of Truth)** lưu toàn bộ bài học, quan hệ nhánh cha–con, liên kết liên quan, trạng thái yêu thích và ghi chú cá nhân. Ghi file luôn theo kiểu nguyên tử (atomic write qua file tạm rồi `rename`).
- `D:\daily-knowledge-stories\learned.md` — Nhật ký dạng bảng Markdown tóm tắt 1 dòng mỗi bài, được đồng bộ tự động bởi `add-story.js`.
- `D:\daily-knowledge-stories\add-story.js` — Script kiểm tra hợp lệ, chống trùng lặp, tự đánh số `#N`, ghi `stories.json` và nối dòng vào `learned.md`.
- `D:\daily-knowledge-stories\server.js` — Máy chủ HTTP cục bộ (`127.0.0.1:3456`) phục vụ thư mục `web/`, API đọc/ghi bài học và kênh SSE (`/api/events`) theo dõi `data/stories.json` để tự động cập nhật trình duyệt theo thời gian thực.
- `D:\daily-knowledge-stories\web\` — Giao diện thuần HTML/CSS/JS gồm 4 màn hình: **Bài mới nhất**, **Lịch sử**, **Tổng hợp**, **Sơ đồ cây**.
- `D:\daily-knowledge-stories\test-app.js` — Bộ kiểm thử tự động (`node test-app.js`).

---

## 3. Quy chuẩn Ngôn ngữ & Phong cách Viết (BẮT BUỘC)

Ứng dụng này dành cho **con người đọc hằng ngày**, vì vậy mọi bài viết, tiêu đề, tóm tắt và nhãn giao diện phải tuân thủ nghiêm ngặt các nguyên tắc sau:

1. **Tiếng Việt chuẩn, tự nhiên, gần gũi:**
   - Viết như một người kể chuyện hiểu biết đang chia sẻ với bạn bè hoặc như một bài viết ngắn hay trên tạp chí khoa học–lịch sử.
   - Dùng tiếng Việt phổ thông chuẩn mực. **Không dùng từ địa phương** trừ trường hợp thật sự cần thiết để diễn tả sắc thái văn hóa hoặc bối cảnh riêng của câu chuyện.
2. **Loại bỏ văn phong AI và lỗi dịch máy:**
   - **Tránh các mẫu câu quen thuộc của AI:** không mở bài kiểu *"Trong thế giới hiện đại đầy biến động..."*, không chèn câu hỏi tu từ sáo rỗng kiểu *"Giải pháp là gì?"*, *"Điều bất ngờ là..."*, *"Tin vui là..."*, *"Điểm thiên tài của nó là..."*.
   - **Không lạm dụng dấu gạch ngang dài (`—`)** trong từng câu; ưu tiên dấu phẩy, dấu chấm và cấu trúc câu gọn gàng.
   - **Không dùng từ lóng, từ pha Anh hoặc cách nói giật gân** như *"cú twist"*, *"hàng hiếm"*, *"hố thỏ"*, *"lên kệ"*, *"lột xác"*, *"phá vỡ trực giác"* trong nội dung bài đọc và giao diện.
   - **Không in đậm tràn lan** giữa câu để tạo kịch tính giả; chỉ nhấn mạnh khi thật sự giúp người đọc dễ quét ý.
3. **Thuật ngữ giao diện (UI) dùng tiếng Việt thuần:**
   - Trong schema JSON, tên khóa `rabbitHoles` được giữ nguyên để tương thích mã nguồn, nhưng **khi hiển thị cho người dùng luôn gọi là "Gợi ý đào sâu" hoặc "Nhánh mở rộng"** (tuyệt đối không dịch sát thành "hố thỏ").
   - Mọi nút bấm, thông báo, tiêu đề mục trên web không gắn tên riêng của một công cụ AI cụ thể (để dùng chung cho cả Antigravity, Claude hay công cụ khác).
4. **Trung thực và có chiều sâu:**
   - Không tóm tắt sách giáo khoa đại trà. Nếu chọn chủ đề rộng, hãy khoan sâu vào **một sự kiện, cơ chế hoặc câu chuyện cụ thể ít người biết**.
   - Chi tiết lịch sử và khoa học phải chính xác; phân biệt rõ đâu là sự thật đã kiểm chứng, đâu là giả thuyết còn tranh luận.

---

## 4. Cấu trúc dữ liệu chuẩn (`data/stories.json`)

Mỗi phần tử trong mảng `stories` có định dạng:

```json
{
  "id": "day-4",
  "dayNumber": 4,
  "date": "YYYY-MM-DD",
  "title": "Tiêu đề tự nhiên, rõ ý, gần gũi với người đọc",
  "shortTitle": "Tên rút gọn hiển thị trên sơ đồ cây và nhật ký (4–10 từ)",
  "summary": "Tóm tắt chính xác nội dung cốt lõi trong 1 câu ngắn",
  "domain": "Chọn 1 trong 10 nhóm lĩnh vực chuẩn bên dưới",
  "subdomains": ["Lĩnh vực phụ 1", "Lĩnh vực phụ 2"],
  "tags": ["Từ khóa 1", "Từ khóa 2", "Từ khóa 3"],
  "era": "Mốc thời gian hoặc giai đoạn (ví dụ: 1919 – Nay)",
  "hook": "1–2 câu mở đầu tự nhiên, dẫn thẳng vào sự việc đáng chú ý",
  "body": [
    "Đoạn văn 1 kể rõ bối cảnh và diễn biến.",
    "Đoạn văn 2 giải thích cơ chế hoặc chi tiết đắt giá.",
    "Đoạn văn 3 nêu kết quả hoặc hậu quả thực tế."
  ],
  "twist": [
    "Ý 1: Điểm đáng chú ý, hệ quả bất ngờ hoặc mối liên hệ với đời sống hôm nay.",
    "Ý 2: Một góc nhìn bổ sung ít người biết."
  ],
  "rabbitHoles": [
    {
      "id": "rh-4-1",
      "title": "Tên ngắn gọn của gợi ý đào sâu 1",
      "prompt": "Tìm hiểu sâu hơn nhánh mở rộng từ Ngày #4: ..."
    }
  ],
  "parentId": null,
  "parentRabbitHoleId": null,
  "relatedIds": [],
  "favorite": false,
  "note": ""
}
```

### Danh sách 10 nhóm `domain` chuẩn (khớp `CATALOG_DOMAINS` trong `web/app.js`)
1. `Sự kiện lịch sử ít người biết`
2. `Nhân vật kỳ lạ trong lịch sử`
3. `Chuyện hậu trường thế giới hiện đại`
4. `Tự nhiên & Khoa học bất ngờ`
5. `Sai sót kỹ thuật & Hiệu ứng dây chuyền`
6. `Bí ẩn khảo cổ & Cổ vật`
7. `Tình báo & Chiến tranh tâm lý`
8. `Địa lý đặc biệt & Vùng đất kỳ lạ`
9. `Tâm lý, Xã hội & Văn hóa`
10. `Phát minh táo bạo & Chuyện nghệ thuật`

### Quy tắc nối nhánh trên Sơ đồ cây
- Nếu bài mới là một chủ đề độc lập: để `"parentId": null`, `"parentRabbitHoleId": null`.
- Nếu bài mới được viết để **đào sâu từ một gợi ý của bài cũ** (ví dụ gợi ý `rh-2-1` của Ngày `#2`): bắt buộc điền `"parentId": "day-2"` và `"parentRabbitHoleId": "rh-2-1"`. Khi đó sơ đồ cây sẽ tự nối bài mới làm nhánh con trực tiếp của Ngày `#2` và đánh dấu gợi ý đó là đã mở.
- Nếu bài mới có điểm chung với bài cũ (cùng thời kỳ, nguyên lý hoặc nhân vật): thêm ID bài cũ vào mảng `"relatedIds"`, ví dụ `["day-1"]`.

---

## 5. Quy trình thêm bài học mới (Áp dụng cho mọi Agent)

Khi người dùng nhắn ngắn gọn như `"hôm nay"`, `"tiếp"`, `"kiến thức mới"`, `"random"` hoặc dán một câu hỏi đào sâu từ web:

1. **Đọc `D:\daily-knowledge-stories\data\stories.json`** để kiểm tra toàn bộ chủ đề đã có (tuyệt đối không lặp lại), lấy số thứ tự kế tiếp `#N` và kiểm tra xem bài mới có nối nhánh `parentId` / `relatedIds` hay không.
2. **Soạn bài học** theo đúng Quy chuẩn Ngôn ngữ ở Mục 3.
3. **Lưu bài qua script `add-story.js`** (tránh sửa tay `stories.json` nếu không cần thiết để đảm bảo kiểm tra hợp lệ và đồng bộ `learned.md`):
   - Truyền JSON vào lệnh: `node D:\daily-knowledge-stories\add-story.js --stdin`
   - Hoặc gửi `POST http://127.0.0.1:3456/api/stories` với payload JSON.
4. **Đảm bảo trang web đang chạy:** kiểm tra `GET http://127.0.0.1:3456/api/health`. Nếu chưa chạy, khởi động nền `node D:\daily-knowledge-stories\server.js`.
5. **Trả lời người dùng** gọn gàng trong khung chat và báo rằng bài mới đã tự động hiển thị tại `http://localhost:3456`.

---

## 6. Kiểm thử khi sửa mã nguồn
Sau bất kỳ thay đổi nào đối với `server.js`, `add-story.js`, `web/app.js` hoặc `data/stories.json`, hãy chạy:

```powershell
cd D:\daily-knowledge-stories
node --check add-story.js
node --check server.js
node --check web/app.js
node test-app.js
```

Đảm bảo kết quả in ra `ALL TESTS PASSED` trước khi bàn giao.
