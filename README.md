# 学校实训系统（Web 学生端）

这是学校实训系统的 Vue 3 网页版学生端，支持手机和电脑浏览器。

## 功能

- 学号、密码登录
- 查询学生实训岗位和打卡流程
- 浏览器定位
- 现场照片选择、5 MB 大小校验和上传
- 签到、签退及退回记录重新提交
- 今日打卡记录和审核状态
- 个人资料和退出登录
- 登录失效后自动返回登录页

## 技术栈

- Vue 3
- Vue Router 4
- Vite 7
- Lucide Icons

## 本地运行

环境要求：Node.js 20.19+ 或 22.12+。

```bash
npm install
npm run dev
```

默认访问地址：`http://localhost:5174`。项目使用独立端口，避免与管理端的 5173 端口冲突。

## 接口地址

默认接口地址位于项目根目录的 `config.js`：

```js
export const API_BASE_URL = '/api'
```

开发环境由 Vite 将 `/api` 代理到 `http://127.0.0.1:8111`，这样可以保留后端的 Shiro 会话 Cookie。部署时也可以通过环境变量覆盖，而不修改源代码：

```bash
VITE_API_BASE_URL=https://api.example.edu.cn npm run build
```

Windows PowerShell：

```powershell
$env:VITE_API_BASE_URL='https://api.example.edu.cn'
npm run build
```

也可以在项目根目录创建 `.env.production.local`：

```text
VITE_API_BASE_URL=/api
```

`VITE_API_BASE_URL` 会在构建时写入产物，修改后需要重新执行构建。

## 生产构建

```bash
npm ci
npm run build
```

生成的静态文件位于 `dist/`。部署时上传 `dist` 目录中的内容，不需要在服务器运行 Node.js。

## Nginx 部署示例

推荐让网页和接口使用同一域名，前端将 `VITE_API_BASE_URL` 设置为 `/api`，由 Nginx 转发到后端：

```nginx
server {
    listen 80;
    server_name training.example.edu.cn;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name training.example.edu.cn;

    root /var/www/training;
    index index.html;
    client_max_body_size 10m;

    ssl_certificate /etc/letsencrypt/live/training.example.edu.cn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/training.example.edu.cn/privkey.pem;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:8111/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

前端使用 Hash 路由，直接刷新页面也不会丢失路由；`try_files` 仍建议保留。

## 跨域和 HTTPS

如果网页与后端不是同域，后端必须：

- 允许网页域名作为 CORS Origin
- 允许 `GET`、`POST`、`PUT`、`OPTIONS`
- 允许 `Content-Type` 和 `X-Token` 请求头
- 需要 Cookie 会话时允许 Credentials，且不能使用通配符 Origin

浏览器定位在正式环境要求 HTTPS。照片上传和接口地址也应使用 HTTPS，避免浏览器拦截混合内容。

## 验证命令

项目包含使用本机 Edge 的界面回归脚本：

```bash
npm run build
npm run dev
npm run verify:ui
```

回归脚本使用模拟接口，不会向真实服务器写入数据，覆盖登录、定位、图片上传、签到、个人信息、退出登录以及桌面和手机布局。
