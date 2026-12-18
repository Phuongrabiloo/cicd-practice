# Todo API: dự án thực hành CI/CD

Ứng dụng ở đây cố tình **rất nhỏ** (một API Todo + Postgres). Thứ cần học là
**đường ống** đưa code từ máy bạn tới môi trường chạy thật: kiểm tra, đóng gói,
phát hành, triển khai, rollback.

## Bức tranh tổng thể

```
 Bạn viết code
     │ git push (nhánh feature) + mở Pull Request
     ▼
┌──────────────────────── CI (.github/workflows/ci.yml) ────────────────────────┐
│ lint ─┐                                                                        │
│       ├─► integration-test (Postgres thật) ─► docker build ─► Trivy scan       │
│ unit-test (Node 24, 26) ┘                                                      │
└────────────────────────────────────────────────────────────────────────────────┘
     │ CI xanh + review  ──►  merge vào main
     ▼
┌──────────────────── Release (.github/workflows/release.yml) ──────────────────┐
│ CI lần nữa ─► build & push image lên GHCR (tag: sha-xxx, main, 1.2.3)          │
│            ─► deploy STAGING  (máy bạn, cổng 8080)                             │
│ Nếu là tag v1.2.3: ─► chờ bạn bấm duyệt ─► deploy PRODUCTION (cổng 8090)       │
└────────────────────────────────────────────────────────────────────────────────┘
          mỗi lần deploy: pull image ─► migrate DB ─► chạy bản mới
                          ─► smoke test ─► lỗi thì tự rollback
```

## Cấu trúc thư mục

| Đường dẫn | Vai trò | Đọc giải thích |
|---|---|---|
| `api/src/` | Code ứng dụng (config, health check, graceful shutdown) | [docs/01-ung-dung.md](docs/01-ung-dung.md) |
| `api/test/` | Unit test và integration test | [docs/01-ung-dung.md](docs/01-ung-dung.md) |
| `api/migrations/`, `api/scripts/migrate.js` | Thay đổi schema DB có kiểm soát | [docs/01-ung-dung.md](docs/01-ung-dung.md) |
| `api/Dockerfile`, `api/.dockerignore` | Đóng gói app thành image | [docs/02-docker.md](docs/02-docker.md) |
| `docker-compose.yml` | Môi trường dev: build từ source | [docs/02-docker.md](docs/02-docker.md) |
| `deploy/docker-compose.yml` | Môi trường staging/prod: chạy image có sẵn | [docs/04-cd-va-deploy-local.md](docs/04-cd-va-deploy-local.md) |
| `.github/workflows/ci.yml` | Pipeline kiểm tra | [docs/03-ci.md](docs/03-ci.md) |
| `.github/workflows/release.yml` | Pipeline phát hành | [docs/04-cd-va-deploy-local.md](docs/04-cd-va-deploy-local.md) |
| `.github/workflows/deploy.yml` | Các bước deploy (dùng lại cho mọi môi trường) | [docs/04-cd-va-deploy-local.md](docs/04-cd-va-deploy-local.md) |
| `.github/dependabot.yml` | Tự đề xuất cập nhật dependency | [docs/03-ci.md](docs/03-ci.md) |
| `.nvmrc` | Một nguồn sự thật cho phiên bản Node | [docs/03-ci.md](docs/03-ci.md) |

Nên đọc docs theo thứ tự 01 → 04.

## Chạy thử trên máy

Cần có: Node 24+ và Docker Desktop.

```bash
# Không cần Docker
cd api
npm ci
npm run lint
npm test

# Cả hệ thống (cần Docker)
cd ..
docker compose up --build
curl http://localhost:3000/version
curl -X POST http://localhost:3000/todos -H "Content-Type: application/json" -d "{\"title\":\"hoc CI/CD\"}"
curl http://localhost:3000/todos
```

## Lộ trình thực hành

- [ ] **Level 1: CI.** Đẩy repo lên GitHub, mở PR, xem CI chạy. Bật branch protection.
- [ ] **Level 2: Image.** Merge vào main, xem image xuất hiện ở mục *Packages* trên GitHub.
- [ ] **Level 3: CD local.** Cài self-hosted runner, bật `LOCAL_DEPLOY_ENABLED`, deploy staging/production.
- [ ] **Level 4: GitOps.** Chuyển sang Kubernetes (kind) + Helm + ArgoCD.
- [ ] **Level 5: Nâng cao.** semantic-release, preview env cho mỗi PR, canary, OIDC, thông báo Discord...

Bài tập "phá có chủ đích" nằm ở cuối mỗi file docs.
