export function createPostgresRepo(pool) {
  return {
    async ping() {
      await pool.query('SELECT 1');
    },
    async list() {
      const { rows } = await pool.query('SELECT id, title, done FROM todos ORDER BY id');
      return rows;
    },
    async create(title) {
      const { rows } = await pool.query(
        'INSERT INTO todos (title) VALUES ($1) RETURNING id, title, done',
        [title],
      );
      return rows[0];
    },
  };
}
