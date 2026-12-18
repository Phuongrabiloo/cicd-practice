import express from 'express';

// createApp nhận repo từ bên ngoài (dependency injection):
// - khi chạy thật: repo Postgres
// - khi unit test: repo trong bộ nhớ, không cần database
export function createApp({ repo, version = 'dev' }) {
  const app = express();
  app.use(express.json());

  // Liveness: tiến trình còn sống không? Không kiểm tra DB.
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  // Readiness: đã sẵn sàng nhận traffic chưa? (DB kết nối được không)
  app.get('/ready', async (_req, res) => {
    try {
      await repo.ping();
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'not ready' });
    }
  });

  // Dùng trong smoke test sau deploy: xác nhận đúng phiên bản đã lên.
  app.get('/version', (_req, res) => res.json({ version }));

  // ---- Phần "nghiệp vụ" (cố tình tối giản) ----
  app.get('/todos', async (_req, res) => {
    res.json(await repo.list());
  });

  app.post('/todos', async (req, res) => {
    const title = req.body?.title;
    if (typeof title !== 'string' || title.trim() === '') {
      return res.status(400).json({ error: 'title is required' });
    }
    res.status(201).json(await repo.create(title.trim()));
  });

  // Express 5 tự chuyển lỗi của async handler tới đây.
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}
