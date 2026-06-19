import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Phục vụ các file tĩnh từ thư mục dist (sau khi build Vite)
app.use(express.static(path.join(__dirname, 'dist')));

// Xử lý Client-Side Routing (đối với React Router nếu có) - Tránh lỗi regex của Express 5 bằng cách dùng middleware
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

const PORT = process.env.PORT || 3003;
app.listen(PORT, () => {
  console.log('====================================');
  console.log(`🚀 SpiroRead Server đang chạy tại:`);
  console.log(`👉 http://localhost:${PORT}`);
  console.log('====================================');
});
