// Mọi cấu hình đều đọc từ biến môi trường (nguyên tắc 12-factor).
// Nhờ vậy CÙNG MỘT image chạy được ở local, staging, production;
// chỉ khác nhau ở giá trị env truyền vào lúc chạy.
export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL,
  // GIT_SHA được "đóng" vào image lúc CI build (xem Dockerfile).
  // Nhìn /version là biết đang chạy commit nào.
  version: process.env.GIT_SHA ?? 'dev',
};
