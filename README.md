# EZTor FULLBLOOD

一款英语词汇学习与翻译工具，支持单词翻译、听写、闪卡复习、弹幕记忆等功能。

## 技术栈

- **框架**: Next.js 16 (App Router, Standalone output)
- **数据库**: SQLite (Prisma ORM)
- **认证**: NextAuth.js
- **UI**: React 19, Tailwind CSS 4, Radix UI, shadcn
- **TTS**: @lobehub/tts
- **LLM**: OpenAI API (支持多供应商)

## CloudBase 部署信息

### 环境信息

- **环境 ID**: `ai-native-d0gjn1krn34e8f051`
- **环境别名**: ai-native
- **区域**: ap-shanghai

### 云托管服务

- **服务名称**: `eztor-app`
- **服务类型**: 容器型 (Container)
- **访问地址**: https://eztor-app-247715-5-1417217411.sh.run.tcloudbase.com
- **CPU**: 1 核
- **内存**: 2 GB
- **最小实例**: 1 (常驻，减少冷启动)
- **最大实例**: 3
- **扩缩容策略**: CPU 使用率 > 70% 时扩容
- **公网访问**: 已开启

### 环境变量

| 变量名 | 说明 |
|--------|------|
| `DATABASE_URL` | SQLite 数据库路径 (file:/app/data/prod.db) |
| `NEXTAUTH_SECRET` | NextAuth 加密密钥 |
| `NEXTAUTH_URL` | NextAuth 回调 URL |
| `NODE_ENV` | 运行环境 (production) |
| `PORT` | 服务端口 (3000) |

### CloudBase 控制台入口

- 云托管详情: https://tcb.cloud.tencent.com/dev?envId=ai-native-d0gjn1krn34e8f051#/platform-run
- 环境概览: https://tcb.cloud.tencent.com/dev?envId=ai-native-d0gjn1krn34e8f051#/overview

## 本地开发

```bash
# 安装依赖
npm install

# 生成 Prisma 客户端
npx prisma generate

# 启动开发服务器
npm run dev
```

## 部署更新

项目已配置 Dockerfile，支持 CloudBase Cloud Run 容器化部署。

### 重新部署

```bash
# 通过 CloudBase CLI 或控制台重新部署
# 代码变更后，在 CloudBase 控制台点击"重新部署"即可
```

## 注意事项

- SQLite 数据存储在容器内 `/app/data/` 目录，容器重启不会丢失数据（同一版本内）
- 但如果服务被删除重建，数据会丢失，建议定期备份
- 首次访问时数据库会自动初始化
