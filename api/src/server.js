import pg from 'pg';
import { createApp } from './app.js';
import { createPostgresRepo } from './repo/postgres.js';
import { config } from './config.js';

// Fail fast: thiếu cấu hình thì chết ngay, để lỗi lộ ra lúc deploy
// thay vì lúc người dùng gọi API.
if (!config.databaseUrl) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const app = createApp({ repo: createPostgresRepo(pool), version: config.version });

const server = app.listen(config.port, () => {
  console.log(`api listening on :${config.port} (version ${config.version})`);
});

// Graceful shutdown: Docker/Kubernetes gửi SIGTERM trước khi dừng container.
// Ta ngừng nhận request mới, xử lý nốt request đang chạy, đóng DB rồi thoát.
// Đây là điều kiện để deploy "không downtime".
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
