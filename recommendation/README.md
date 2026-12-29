# Lộ trình chuẩn hóa Supabase Database (`recommendation/`)

Bộ tài liệu này giúp bạn **dọn sạch, thống nhất và siết quyền bảo mật** cho database Supabase từ `swin360` **mà không làm sập app đang chạy**.

---

## Thứ tự thực hiện

### 1. `01_step1_rls_and_views.sql` (Làm trước — an toàn nhất)
- Siết quyền truy cập (RLS): dữ liệu sinh viên (`std_stt`, `std_inf`, `aca_trans`, `std_list`, `attendance`...) và bảng nghiệp vụ nội bộ chỉ tài khoản **đã đăng nhập** mới đọc/ghi được; khóa kín bảng `gced_survey_admin_credentials`.
- Tạo bảng chuẩn kỳ học **`public.terms`** (`Sep-26`, `Jan-27`, `May-26`...) làm nguồn duy nhất.
- Tạo 5 **SQL View** chuẩn hóa tên cột & ép kiểu số (không xóa, không sửa bảng cũ):
  - `v_students` (gộp `std_stt` + `std_inf`, thống nhất `cccd` / `student_code` / `student_login`)
  - `v_people` (gộp `lecturer` + `staff` + `canvas_access_staff` theo `handle`)
  - `v_course_offerings` (chuẩn hóa `term_code` cho `course_list`)
  - `v_class_lecturers` (tự tách chuỗi `"landh4: 36"` thành `lecturer_handle` + `allocated_hours`)
  - `v_transcripts` (ép `credit_points`, `mark`, `no_of_enrollment` sang số an toàn)

> **Lưu ý:** Trong file SQL có 2 khối được tạm comment cho các bảng `gced_survey_*` và `gced_tutoring/cod/logistics` phòng trường hợp portal giảng viên/khảo sát của bạn còn truy cập không đăng nhập. Chỉ bỏ comment khi chắc chắn portal đó đã bật Supabase Auth.

---

### 2. `02_step2_core_schema_migration.sql` (Tạo bộ khung lõi 5 bảng chuẩn)
Chỉ tạo **bảng mới (`core_*`)** và chép dữ liệu sạch từ bảng cũ sang (chạy lại nhiều lần không lỗi):
1. `core_students` — hồ sơ sinh viên duy nhất
2. `core_people` — giảng viên & nhân sự duy nhất
3. `core_courses` — danh mục môn học duy nhất
4. `core_class_offerings` — lớp mở theo từng kỳ (khóa ngoại về `terms` và `core_courses`)
5. `core_class_lecturers` — bảng nối Lớp ↔ Giảng viên kèm cột `allocated_hours`

App hiện tại vẫn dùng bảng cũ bình thường trong lúc bạn kiểm tra và chuyển dần từng màn hình sang đọc `core_*` / `v_*`.

---

### 3. `03_from_swin360_to_supabase_v2.py` (Script cào thống nhất cho Google Colab)
- Vẫn ghi đúng vào các bảng cũ để app đang chạy hiểu ngay 100% (giữ `half = 'Không chia Half'` cho bảng legacy để không lệch Attendance / Roll Call).
- Làm sạch dữ liệu ngay lúc cào: ép kiểu số (`int`/`float`), ngày (`YYYY-MM-DD`), lọc trùng lặp, tách riêng số giờ giảng viên `: 36`, tự ghi nhật ký vào `public.sync_log`.
- Không xóa dữ liệu cũ nếu danh sách cào về bị rỗng; có retry khi rớt mạng.
- **Sau khi đã chạy file SQL Bước 2**, chỉ cần tích ô **"Đồng bộ thêm sang bộ bảng core\_\*"** (hoặc đổi `SYNC_CORE_TABLES = True`) là mỗi lần kéo dữ liệu sẽ tự động nuôi song song cả bảng cũ lẫn bộ khung `core_*`.

> **Secrets cần có trong Colab:** `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` (không dán cookie cố định vào code).

---

### 4. `04_step3_core_transcripts.sql` (Bảng điểm chuẩn hóa `core_transcripts`)
- Tạo bảng **`public.core_transcripts`** có khóa ngoại về `core_students(student_code)` và ép kiểu số sẵn (`credit_points`, `mark_numeric`, `enrollment_attempt`, `row_no`, `term_code`).
- Bật RLS chỉ cho tài khoản `authenticated` đọc/ghi; tạo index theo `student_code`, `student_login`, `subject_code`, `term_code`, `status`.
- Backfill an toàn 1 lần duy nhất (chỉ chạy khi `core_transcripts` đang rỗng) và trỏ view `v_transcripts` sang đọc từ `core_transcripts`.

