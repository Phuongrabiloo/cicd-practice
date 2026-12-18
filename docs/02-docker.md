# 02: Docker: đóng gói thành một "artifact" bất biến

## Vì sao CI/CD gần như luôn đi kèm container?

Câu "trên máy em chạy mà" xảy ra vì môi trường khác nhau: phiên bản Node, thư
viện hệ điều hành, biến môi trường... Container giải quyết bằng cách đóng gói
**app + runtime + thư viện hệ thống** thành một **image**. Image đó chạy giống
hệt nhau ở mọi nơi có Docker.

Với CD, image chính là **artifact**: sản phẩm của bước build, được đánh định
danh, lưu trữ, rồi *thăng cấp* (promote) qua các môi trường. Thứ được thăng cấp
là image, không phải source code.

Vài khái niệm cần phân biệt:
- **Image**: bản mẫu chỉ đọc, gồm nhiều **layer** xếp chồng (giống nhiều commit).
- **Container**: một tiến trình chạy từ image, có thêm một lớp ghi tạm thời.
- **Registry**: kho chứa image (Docker Hub, GHCR, ECR...). Giống npm registry nhưng dành cho image.
- **Tag** (`:main`, `:1.2.3`): nhãn *có thể dời* sang image khác, giống tên nhánh git.
- **Digest** (`@sha256:ab12...`): hash nội dung, **bất biến**, giống commit SHA.

## Giải phẫu `api/Dockerfile`

### Layer và cache: thứ tự dòng là có chủ đích
Mỗi lệnh `COPY` hoặc `RUN` tạo một layer. Khi build lại, Docker dùng lại layer cũ
**cho tới dòng đầu tiên có input thay đổi**. Từ dòng đó trở đi, mọi thứ build lại.

```dockerfile
COPY package.json package-lock.json ./   # (1) ít khi đổi
RUN npm ci --omit=dev                    # (2) chậm, nhưng được cache nhờ (1)
...
COPY src ./src                           # (3) đổi liên tục
ARG GIT_SHA                              # (4) đổi MỖI commit, nên đặt gần cuối
```
Nếu viết `COPY . .` rồi mới `npm ci`, mỗi lần sửa một dòng code sẽ cài lại toàn
bộ dependency. Build nhanh hay chậm phụ thuộc phần lớn vào thứ tự này.

### Multi-stage build
Có hai `FROM`. Stage `deps` cài dependency, stage `runtime` chỉ **copy kết quả**
sang. Mọi thứ còn lại ở stage trước (cache npm, file tạm) bị bỏ đi.

Với Node, lợi ích chỉ ở mức vừa phải. Với ngôn ngữ biên dịch (Go, Java, Rust)
thì rất lớn: stage build cần cả bộ compiler nặng hàng trăm MB, còn stage runtime
chỉ cần một file binary vài MB.

### Giảm bề mặt tấn công
- `node:26-alpine` dùng Alpine Linux (khoảng 5 MB) thay cho Debian đầy đủ.
- Xoá `npm`/`npx` khỏi image runtime: app không cần chúng khi chạy, và chúng kéo
  theo hàng trăm package con. Mỗi package là một nguồn CVE tiềm năng mà Trivy sẽ báo.
- `.dockerignore` loại `node_modules`, `test`, `.env` khỏi **build context**
  (thư mục được gửi cho Docker daemon). Image nhẹ hơn, build nhanh hơn, và quan
  trọng nhất là không vô tình nhét file bí mật vào image.
- `USER node`: không chạy bằng root. Nếu app bị khai thác, kẻ tấn công chỉ có
  quyền của một user thường trong container.

### `HEALTHCHECK`
Docker tự gọi `/health` định kỳ và đánh dấu container `healthy`/`unhealthy`. Lệnh
`docker compose up --wait` trong pipeline deploy dựa vào trạng thái này để biết
bản mới đã thực sự chạy được hay chưa.

### `ARG GIT_SHA` → `ENV GIT_SHA`
`ARG` chỉ tồn tại lúc build, `ENV` tồn tại lúc chạy. CI truyền
`--build-arg GIT_SHA=<commit>`, Dockerfile chuyển nó thành biến môi trường, và
`/version` đọc ra. Nhờ đó image mang theo "giấy khai sinh" của chính nó.

## Hai file compose, hai mục đích

| | `docker-compose.yml` (gốc) | `deploy/docker-compose.yml` |
|---|---|---|
| Dùng cho | Dev trên máy | Staging / Production |
| Image lấy từ đâu | `build: ./api`, build từ source | `image: ${IMAGE_REF}`, kéo từ registry |
| Migration | Service `migrate` tự chạy trước `api` | Pipeline gọi riêng `compose run migrate` |
| Ai chạy | Bạn gõ lệnh | Pipeline CD |

Sự khác biệt về nguồn image là điểm mấu chốt. **Môi trường deploy không bao giờ
build.** Nó chỉ chạy đúng image mà CI đã build, test và quét.

Một số chi tiết trong compose:
- `depends_on: condition: service_healthy`: chỉ khởi động API khi Postgres đã
  *thực sự* nhận kết nối, không chỉ là container đã start. Thiếu điều kiện này
  thì lỗi khởi động ngẫu nhiên sẽ xuất hiện (race condition).
- `service_completed_successfully`: API chỉ chạy khi migration đã **xong và thành công**.
- `volumes: db-data`: dữ liệu Postgres nằm ngoài container, nên xoá container
  thì dữ liệu vẫn còn.

---

### Bài tập
1. `docker compose build`, sửa một dòng trong `src/app.js`, rồi build lại. Xem log:
   bước `npm ci` có ghi `CACHED` không? Sau đó thử đảo thứ tự cho `COPY src` lên
   trước `npm ci` và so sánh.
2. `docker image ls`: so dung lượng image của bạn với `node:26` (bản không phải alpine).
3. `docker compose exec api whoami`: phải ra `node`, không phải `root`.
4. `docker history <image>`: xem từng layer và dung lượng của nó.
