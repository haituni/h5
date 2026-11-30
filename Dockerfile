# 打卡 H5 学生端：构建 → 静态托管
# 构建产物按 /checkin/ 子路径发布（生产网关反代 /checkin/ → 本容器，去前缀）
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --registry=https://registry.npmmirror.com
COPY . .
RUN npm run build -- --base=/checkin/

FROM nginx:1.27-alpine
COPY docker/h5.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
