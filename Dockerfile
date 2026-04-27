FROM node:20-alpine

WORKDIR /app

# 安装依赖
COPY package.json package-lock.json ./
RUN npm install --omit=dev --legacy-peer-deps

# 拷贝源码（排除 instances 数据目录，由 volume 挂载）
COPY lib/       ./lib/
COPY packages/  ./packages/
COPY public/    ./public/
COPY config.env ./config.env

# instances 数据目录持久化挂载点
VOLUME /app/instances

# 管理 API 端口
EXPOSE 3000

# Node-RED 实例端口区间（2000-2300，按需调整）
EXPOSE 2000-2300

# 启动管理器（读取 config.env → HOST/API_PORT/BASE_PORT 等）
CMD ["node", "lib/manager.js"]
