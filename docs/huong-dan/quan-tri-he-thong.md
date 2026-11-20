# Hướng dẫn bộ phận Quản trị hệ thống

**Vai trò thường dùng:** Quản trị hệ thống (`ADMIN`). Tài khoản này có quyền cấu hình và xử lý nghiệp vụ trên toàn hệ thống. Chỉ cấp vai trò này cho người thật sự chịu trách nhiệm quản trị.

## Công việc chính

### 1. Tạo tài khoản và cấp vai trò

1. Mở **Người dùng** → chọn **Tạo người dùng**.
2. Nhập tên đăng nhập, họ tên và thông tin liên hệ cần thiết.
3. Đặt mật khẩu ban đầu đủ mạnh; gửi mật khẩu cho người dùng qua kênh riêng và đề nghị đổi theo quy định nội bộ.
4. Chọn vai trò phù hợp với nhiệm vụ, giữ tài khoản ở trạng thái đang hoạt động nếu người dùng cần đăng nhập.
5. Lưu và kiểm tra tài khoản trong danh sách.

Không cấp `ADMIN` chỉ để người dùng “thử xem có mở được không”. Hãy dùng tài khoản thử nghiệm với đúng vai trò nghiệp vụ.

### 2. Quản lý vai trò và quyền

- Mở **Phân quyền** để xem vai trò và quyền hiện có.
- Chỉ thay quyền khi có yêu cầu được phê duyệt; một thay đổi có thể ảnh hưởng đến tất cả người dùng mang vai trò đó.
- Ưu tiên cấp quyền tối thiểu cần cho công việc.
- Kiểm tra tài khoản quản trị hoạt động trước khi thay đổi vai trò/quyền quản trị để tránh khóa quyền truy cập hệ thống.

### 3. Chuẩn bị danh mục, vật phẩm và mẫu

- **Danh mục:** tạo tên/mã rõ ràng, tránh tạo nhiều danh mục trùng nghĩa.
- **Vật phẩm:** dùng mã duy nhất, tên dễ nhận diện và đơn vị tính nhất quán.
- Chọn cách theo dõi **theo số lượng** cho hàng quản lý số lượng; chọn **theo số sê-ri** cho từng thiết bị cần nhận diện riêng.
- **Mẫu vật phẩm:** khai báo các thông tin thực sự cần lưu cho nhóm vật phẩm; đánh dấu bắt buộc có cân nhắc.
- **Mẫu kiểm tra:** tạo các tiêu chí ngắn gọn, quan sát/đánh giá được và chỉ đánh dấu bắt buộc khi cần.

Không đổi cách theo dõi của vật phẩm đã phát sinh giao dịch. Mẫu đang được gắn với vật phẩm cũng có thể bị giới hạn chỉnh sửa để bảo toàn dữ liệu.

### 4. Giám sát vận hành

- Dùng **Tổng quan**, **Tồn kho** và **Báo cáo** để theo dõi số liệu.
- Dùng **Duyệt nhập** và **Duyệt xuất** để xem phiếu cần quyết định.
- Trước khi duyệt, kiểm tra vật phẩm, số lượng, kết quả kiểm tra và ghi chú. Nếu không chấp nhận, ghi lý do từ chối rõ ràng.
- Quản lý người dùng bằng trạng thái tài khoản; không xóa hoặc vô hiệu hóa tài khoản đang cần cho quy trình.

## Khi cần hỗ trợ

Nếu một chức năng không xuất hiện, kiểm tra vai trò/quyền của tài khoản trước. Nếu dữ liệu hoặc trạng thái phiếu không hợp lý, tạm dừng xử lý và xác minh với bộ phận nghiệp vụ liên quan thay vì tạo phiếu thay thế ngay.
