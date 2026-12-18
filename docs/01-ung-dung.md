# 01: Ứng dụng: viết code sao cho "deploy được"

Phần nghiệp vụ (2 endpoint Todo) không quan trọng. Quan trọng là vài **quy ước**
khiến một ứng dụng chạy tốt trong pipeline và trong container. Pipeline tốt đến
đâu cũng không cứu được một app không tuân theo các quy ước này.

## 1. Cấu hình qua biến môi trường: `api/src/config.js`

Bản chất của CD là **build một lần, chạy ở nhiều nơi**. Image ở staging và
production phải là *cùng một file*. Vậy thứ khác nhau giữa các môi trường
(địa chỉ DB, mật khẩu, cổng) không được nằm trong code hay trong image. Nó phải
được **bơm vào lúc chạy**, qua biến môi trường.

Nếu viết cứng `if (env === 'production') dbHost = '...'` thì mỗi môi trường cần
một bản build riêng. Khi đó thứ bạn test ở staging *không phải* thứ chạy ở
production, và toàn bộ ý nghĩa của staging mất đi.

Nguyên tắc này đến từ **The Twelve-Factor App** (12factor.net), mục III. Nên đọc
hết 12 mục, vì gần như mục nào cũng liên quan tới CI/CD.

## 2. Fail fast: `api/src/server.js`

Thiếu `DATABASE_URL` thì app thoát ngay với exit code 1. Lý do: lỗi cấu hình phải
lộ ra **ngay lúc deploy**, để pipeline phát hiện và rollback. Không nên để app
"chạy được" rồi lỗi khi người dùng đầu tiên gọi vào.

## 3. Ba endpoint dành cho máy, không dành cho người

| Endpoint | Câu hỏi nó trả lời | Ai dùng |
|---|---|---|
| `/health` | Tiến trình còn sống không? | Docker `HEALTHCHECK`, Kubernetes *liveness probe*. Fail thì **khởi động lại** container |
| `/ready` | Đã sẵn sàng nhận request chưa (DB kết nối được chưa)? | Kubernetes *readiness probe*, smoke test. Fail thì **ngừng gửi traffic**, không restart |
| `/version` | Đang chạy commit nào? | Smoke test sau deploy, con người khi debug |

Vì sao tách `/health` và `/ready`? Giả sử DB chết 30 giây. Nếu `/health` kiểm tra
DB, mọi container API sẽ bị restart hàng loạt. Việc đó vô ích (restart không làm
DB sống lại) và còn gây thêm tải. Đúng ra chỉ nên *tạm ngừng gửi traffic*, và đó
là việc của `/ready`.

`/version` trả về `GIT_SHA`, giá trị CI "đóng" vào image lúc build. Đây là sợi
dây **truy vết** (traceability) nối từ container đang chạy về commit, rồi về PR,
rồi về người viết. Smoke test dùng nó để xác nhận *đúng* bản mới đã lên, chứ
không phải bản cũ vẫn đang chạy.

## 4. Graceful shutdown: `api/src/server.js`

Khi deploy bản mới, Docker/Kubernetes dừng container cũ bằng cách gửi tín hiệu
**SIGTERM**, chờ một lúc (mặc định 10s với Docker, 30s với K8s), rồi mới **SIGKILL**.

App bắt SIGTERM, `server.close()` để ngừng nhận kết nối mới nhưng xử lý nốt
request đang dở, đóng pool DB rồi mới thoát. Không có bước này thì mỗi lần deploy
sẽ cắt ngang vài request. Đây là nền móng của **zero-downtime deployment**.

Liên quan: Dockerfile dùng `CMD ["node", "src/server.js"]` chứ không dùng
`npm start`. Lý do: `npm` không chuyển tiếp SIGTERM cho tiến trình con, nên app
sẽ không bao giờ nhận được tín hiệu.

## 5. Dependency injection để test được: `api/src/app.js`

`createApp({ repo })` nhận "kho dữ liệu" từ bên ngoài:
- Chạy thật: `createPostgresRepo(pool)`
- Unit test: `createMemoryRepo()`, lưu trong RAM

Nhờ vậy unit test chạy trong vài mili-giây, không cần DB. Đây không phải chuyện
"code đẹp" mà là chuyện **tốc độ vòng phản hồi**: CI càng nhanh thì dev càng
chạy nó thường xuyên.

## 6. Hai loại test: `api/test/`

```
          ▲ chậm, đắt, sát thực tế
          │   E2E / smoke test      (sau deploy: curl /ready, /version)
          │   Integration test      (Postgres thật, chạy migration thật)
          │   Unit test             (RAM, vài ms)
          ▼ nhanh, rẻ, nhiều
```
Đây là **kim tự tháp test**: nhiều test rẻ ở đáy, ít test đắt ở đỉnh.

- **Unit** (`test/unit/`) bắt lỗi logic: validate thiếu, sai status code.
- **Integration** (`test/integration/`) bắt lỗi unit test *không thể* thấy: SQL
  sai cú pháp, quên migration, cột sai kiểu. Test này tự `skip` khi không có
  `DATABASE_URL`, nên trên máy bạn nó bị bỏ qua còn trong CI nó chạy thật.
- **Smoke** (trong `deploy.yml`) trả lời câu hỏi: hệ thống *đã triển khai* có thực
  sự sống không?

Test runner là `node:test` có sẵn trong Node, để bớt một dependency.

## 7. Migration: `api/migrations/` + `api/scripts/migrate.js`

Code deploy lại được bao nhiêu lần cũng được, nhưng **database có trạng thái**.
Migration là cách thay đổi schema *có phiên bản, có thứ tự, chạy tự động*.

Runner trong dự án được viết tay (khoảng 40 dòng) để bạn thấy bản chất:
1. Bảng `schema_migrations` ghi lại file nào đã chạy.
2. Đọc các file `.sql` theo thứ tự tên (`001_`, `002_`...).
3. File nào chưa chạy thì chạy **trong một transaction**. Lỗi thì rollback, DB
   không bị kẹt ở trạng thái nửa vời.
4. Chạy lại bao nhiêu lần cũng an toàn (**idempotent**).

Dự án thật sẽ dùng công cụ như node-pg-migrate, Flyway, Liquibase, Prisma
Migrate. Chúng làm đúng những việc trên, cộng thêm khoá chống chạy song song,
down-migration, v.v.

**Điều quan trọng nhất về migration trong CD:** rollback *code* thì dễ (chạy lại
image cũ), nhưng rollback *schema* thì không. Vì vậy migration phải **tương thích
ngược**, tức code cũ vẫn chạy được trên schema mới. Muốn đổi tên cột thì làm theo
kiểu *expand / contract*: thêm cột mới, deploy code ghi vào cả hai cột, chuyển dữ
liệu, rồi một release sau mới xoá cột cũ.

## 8. `package-lock.json` và `npm ci`

`package.json` ghi `"express": "^5.3.0"`, nghĩa là "5.x bất kỳ ≥ 5.3.0". Hôm nay
cài ra 5.3.0, tháng sau có thể ra 5.4.0. Lockfile ghi **chính xác** phiên bản
của mọi package (kể cả package con) cùng hash kiểm tra.

`npm ci` (dùng trong CI và Dockerfile) cài **đúng** theo lockfile. Nếu lockfile
lệch với package.json thì nó báo lỗi chứ không tự sửa. Đó là **build tái lập
được** (reproducible build): máy bạn, CI và image cho cùng một kết quả.

---

### Bài tập phá có chủ đích
1. Sửa SQL trong `api/src/repo/postgres.js` thành `SELECT ... FROM todo` (thiếu
   chữ s). Chạy `npm test`: vẫn xanh! Mở PR: job **integration-test** đỏ. Bạn vừa
   thấy tận mắt vì sao cần nhiều tầng test.
2. Thêm `api/migrations/002_add_priority.sql` có cột `priority INT NOT NULL DEFAULT 0`.
   Xem migration tự chạy trong CI và lúc deploy.
3. Dùng `docker compose up`, rồi `docker compose stop api`, và xem log: có dòng
   `SIGTERM received` không?
