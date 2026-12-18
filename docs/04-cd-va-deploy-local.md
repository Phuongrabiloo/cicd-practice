# 04: CD và deploy ngay trên máy local

## Delivery hay Deployment?
- **Continuous Delivery**: mọi commit trên `main` đều *sẵn sàng* để phát hành.
  Việc đưa lên production cần con người bấm nút.
- **Continuous Deployment**: không có nút nào. Qua hết kiểm tra là tự lên production.

Dự án này kết hợp cả hai: `main` thì **tự deploy staging**, còn production cần
**tag + người duyệt**. Đây là mô hình rất phổ biến ngoài thực tế.

## Câu hỏi: thực hành deploy trên local được không?

**Được.** Nhưng cần hiểu một vấn đề mạng có tính nền tảng trước.

Runner mặc định của GitHub là máy ảo trên cloud. Máy bạn nằm sau router/NAT,
không có IP công khai, nên **runner trên cloud không thể kết nối vào máy bạn**.
Lệnh kiểu `ssh localhost` từ GitHub là vô nghĩa.

Có hai mô hình deploy, và cả hai đều giải quyết được vấn đề này:

```
PUSH-based (CI đẩy vào môi trường)        PULL-based (môi trường tự kéo về)
┌────────┐  kết nối vào  ┌──────────┐      ┌────────┐            ┌──────────┐
│ GitHub │ ────────────► │  Server  │      │ GitHub │ ◄───────── │  Agent   │
└────────┘   (cần IP,    └──────────┘      └────────┘  hỏi: "có  │ trong    │
             cần SSH key)                               gì mới?" │ môi trường│
                                                                 └──────────┘
```

| Cách | Mô hình | Dự án này |
|---|---|---|
| **Self-hosted runner** trên máy bạn | Runner chủ động mở kết nối *ra ngoài* tới GitHub và hỏi "có job cho tôi không?" (long-polling). Không cần mở cổng nào. | ✅ Level 3, đã cấu hình sẵn |
| **ArgoCD** trong Kubernetes local (kind) | GitOps: ArgoCD định kỳ đọc repo Git, thấy cấu hình thay đổi thì tự đồng bộ cluster | Level 4 |
| Tunnel (ngrok, Cloudflare Tunnel) + SSH | Push, mở một lỗ từ internet vào máy | ❌ Không khuyến khích, rủi ro bảo mật |

Điểm hay là cả hai cách được chọn đều theo hướng **kết nối từ trong ra ngoài**.
Đó cũng là lý do ngoài thực tế, các doanh nghiệp có hạ tầng nội bộ dùng
self-hosted runner hoặc GitOps chứ không mở SSH ra internet.

## Luồng release: `.github/workflows/release.yml`

```
push main ─► ci (gọi lại ci.yml) ─► publish ─► deploy-staging
push v1.2.0 ─► ci ─► publish ─► deploy-staging ─► [chờ duyệt] ─► deploy-production
```

### Job `publish`: tạo artifact
1. Đăng nhập **GHCR** (GitHub Container Registry) bằng `GITHUB_TOKEN`. Không cần
   tạo secret nào, vì job đã được cấp quyền `packages: write`.
2. `metadata-action` sinh nhiều tag cho **cùng một image**:
   - `sha-a1b2c3d`: truy ngược về commit
   - `main`: "bản mới nhất của main" (tag này dời liên tục)
   - `1.2.0` và `1.2`: khi bạn tạo tag git `v1.2.0` (semantic versioning)
3. Build và push, rồi lấy ra **digest** (`sha256:...`).

### Vì sao deploy bằng digest, không bằng tag?
Tag `main` có thể bị dời bởi một lần push khác **ngay trong lúc** staging đang
deploy. Nếu production deploy theo tag, nó có thể nhận một image chưa từng qua
staging. Digest là hash nội dung, nên `image@sha256:abc...` hôm nay hay năm sau
vẫn là đúng image đó.

Đây là nguyên tắc **build once, deploy many / promote the same artifact**: thứ
lên production phải *chính xác* là thứ đã chạy ổn ở staging.

## Các bước một lần deploy: `.github/workflows/deploy.yml`

Đây là reusable workflow, được gọi một lần cho staging và một lần cho production
với input khác nhau. Vậy là có **một quy trình** cho mọi môi trường.

| # | Step | Ý nghĩa |
|---|---|---|
| 1 | Remember current version | Ghi lại image đang chạy, để có đích mà rollback |
| 2 | Pull image | Kéo về trước. Nếu registry lỗi thì dừng ở đây, bản cũ vẫn chạy nguyên |
| 3 | Start database | `up --wait` chờ DB healthy |
| 4 | **Run migrations** | Một bước riêng, chạy *trước* code mới. Fail thì code mới không lên |
| 5 | Deploy new version | `up -d --wait api` thay container và chờ `HEALTHCHECK` pass |
| 6 | **Smoke test** | Gọi `/ready` (DB thông chưa?) và `/version` (có đúng commit này không?) |
| 7 | **Rollback** | `if: failure()`: bất kỳ bước nào trên lỗi thì chạy lại image ở bước 1 |

Giới hạn cần biết: rollback chỉ quay lại **code**, không quay lại migration. Đó là
lý do migration phải tương thích ngược (xem docs/01, mục 7).

### GitHub Environments
`environment: staging` / `production` trong job không chỉ là cái nhãn. Vào
**Settings → Environments**, mỗi môi trường có:
- **Secrets riêng**, ví dụ `DB_PASSWORD` của prod khác staging. Job chỉ đọc được
  secret của môi trường mà nó khai báo.
- **Required reviewers**: job dừng lại và chờ người được chỉ định bấm *Approve*.
  Đây chính là "nút bấm" của Continuous Delivery. Với repo **private** trên gói
  free, tính năng này có thể không có. Repo **public** thì dùng được.
- **Lịch sử deploy**: trang repo hiện bản nào đang chạy ở đâu.

`concurrency: deploy-<env>` đảm bảo không bao giờ có hai lần deploy cùng lúc vào
cùng một môi trường.

## Hướng dẫn chạy Level 3 trên máy Windows của bạn

1. **Cài Docker Desktop** (bật WSL 2 backend). Kiểm tra: `docker run hello-world`.
2. **Đẩy repo lên GitHub** (nên để public cho dễ thực hành Environments).
3. **Cài self-hosted runner trong WSL (Ubuntu)**. Workflow dùng `bash`, `curl`
   và nhãn `linux`, nên chạy trong WSL thì đơn giản hơn chạy runner Windows:
   - Repo → **Settings → Actions → Runners → New self-hosted runner → Linux**
   - Làm theo các lệnh GitHub hiển thị (tải, `./config.sh`, `./run.sh`) trong terminal WSL.
   - Docker Desktop → Settings → Resources → **WSL integration**: bật cho distro
     của bạn, để lệnh `docker` dùng được trong WSL.
4. **Tạo Environments**: `staging` (không cần duyệt) và `production` (thêm chính
   bạn vào *Required reviewers*).
5. **Bật deploy**: Settings → Secrets and variables → Actions → **Variables** →
   tạo `LOCAL_DEPLOY_ENABLED` = `true`.
6. Merge một PR vào `main`, rồi mở http://localhost:8080/version.
7. Phát hành production:
   ```bash
   git tag v0.1.0 && git push origin v0.1.0
   ```
   Duyệt trên GitHub, rồi mở http://localhost:8090/version.

> ⚠️ Self-hosted runner chạy code từ workflow trên máy thật của bạn. Đừng gắn
> nó vào repo **public** cho phép người lạ mở PR chạy workflow trên runner đó.
> `ci.yml` (chạy cho PR) chỉ dùng `ubuntu-latest`, còn runner của bạn chỉ nhận
> job deploy, vốn chạy khi đã vào `main` hoặc có tag. Hãy giữ nguyên cách tách này.

---

### Bài tập phá có chủ đích
1. **Rollback**: sửa `/ready` cho luôn trả 503, rồi merge. Smoke test đỏ, step
   *Rollback* chạy, và `localhost:8080/version` vẫn ra commit cũ.
2. **Migration hỏng**: thêm `003_broken.sql` có lỗi cú pháp. Deploy dừng ở bước 4
   và bản cũ vẫn phục vụ bình thường.
3. **Promote**: tạo tag, nhưng *chưa* duyệt production. So sánh `:8080/version`
   với `:8090/version`. Duyệt xong thì so lại.
4. **Secret theo môi trường**: thêm secret `DB_PASSWORD` riêng cho production.
   (Gợi ý: Postgres chỉ đọc mật khẩu ở lần khởi tạo volume *đầu tiên*. Bạn sẽ gặp
   lỗi gì, và vì sao?)

## Tiếp theo: Level 4 (GitOps với Kubernetes local)
`kind create cluster` → viết Helm chart cho API → cài ArgoCD → tách repo
`infra`. Từ đó CI chỉ còn việc **sửa image digest trong repo infra**, và ArgoCD
tự kéo về cluster. Lúc này bạn sẽ thấy rõ ranh giới: **CI tạo artifact, CD đồng
bộ trạng thái mong muốn**.
