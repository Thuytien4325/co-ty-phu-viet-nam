# Thư mục nhân vật 3D (.glb)

Thư mục này chứa các model nhân vật 3D định dạng `.glb` (glTF 2.0 nhị phân) được phục vụ tĩnh tại `/models/characters/` và đồng bộ tự động qua `manifest.json`.

## Quy trình 2 bước thêm nhân vật `.glb` mới

1. Đặt file `.glb` vào `public/models/characters/` (ví dụ `public/models/characters/ten_nhan_vat.glb`).
2. Thêm 1 entry vào mảng `characters` trong `public/models/characters/manifest.json`.

Sau khi thêm vào `manifest.json`, nhân vật sẽ tự xuất hiện trong Tủ đồ 3D và có thể đồng bộ cho cả phòng chơi online.

## Giải thích các trường trong `manifest.json`

- `id`: Mã định danh duy nhất, khớp `/^[a-z0-9][a-z0-9-_]{0,63}$/` (ví dụ `"yasuo"`).
- `name`: Tên hiển thị đa ngôn ngữ `{ "vi", "en", "fr" }`.
- `file`: Đường dẫn công khai bắt đầu bằng `"/models/characters/"` (ví dụ `"/models/characters/yasuo.glb"`).
- `targetHeight`: Chiều cao chuẩn trên bàn cờ (mặc định `0.85`).
- `rotationY`: Góc xoay quanh trục Y tính bằng radian để nhân vật hướng mặt về `+Z` (mặc định `0`).
- `offsetY`: Độ cao chân nhân vật đặt lên đĩa đế người chơi (mặc định `0.048`).
- `anchorBone`: Tên bone hoặc node gốc dưới chân (tùy chọn) để căn tâm X/Z theo gốc chân thay vì tâm BoundingBox, tránh lệch tâm khi model có vũ khí hoặc cánh vươn sang bên.
- `idleClip`: Tên clip animation đứng yên (tùy chọn; nếu bỏ trống sẽ lấy clip đầu tiên nếu model có animation).
- `accent`: Màu nhấn hex dùng cho huy hiệu 2D và giao diện chọn nhân vật.
- `tags`: Nhãn phân loại tùy chọn (ví dụ `["chibi", "glb"]`).

## Khuyến nghị kỹ thuật & dung lượng

- Khuyến nghị mỗi file `.glb` nhỏ hơn **3-5 MB** để tải nhanh khi vào bàn cờ.
- Giới hạn cứng của Cloudflare Workers Static Assets là **25 MB** cho mỗi tệp tĩnh.
- Ưu tiên tối ưu bằng `glTF-Transform` với `EXT_meshopt_compression` và `EXT_texture_webp` (resize texture, loại bỏ dữ liệu thừa) thay vì Draco; phần giải mã dùng `MeshoptDecoder` được nhúng inline trong chunk JS lazy-load của `GlbCharacter` nên không cần tải thêm file decoder WASM riêng.
- Có thể dùng nút **"Thử file .glb từ máy"** trong Tủ đồ 3D để kiểm tra nhanh chiều cao, hướng mặt `+Z` và animation trước khi đưa vào `manifest.json`.
