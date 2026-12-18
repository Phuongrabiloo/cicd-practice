// Repo giả lưu trong RAM, chỉ dùng cho unit test.
export function createMemoryRepo() {
  const todos = [];
  let nextId = 1;
  return {
    async ping() {},
    async list() {
      return [...todos];
    },
    async create(title) {
      const todo = { id: nextId++, title, done: false };
      todos.push(todo);
      return todo;
    },
  };
}
