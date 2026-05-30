# Abyss Glow

[English](README.md)

Abyss Glow 是一个 voice-first 的 AI 英语口语陪练应用，面向正在练习英语的中文母语用户。界面刻意保持简单：一只深海水母、实时对话文本，以及一个语音按钮。

它不是考试备考产品，不是背单词工具，也不是课程目录。它关注的是：让用户在真实工作和生活场景里开口说英语，并在会后看到清楚的复盘。

## 功能

- 通过 Gemini Live API 进行实时语音对话
- 使用 `AudioWorklet` 在浏览器里采集麦克风音频
- 支持流式音频播放和用户打断
- 根据场景生成口语练习
- 会后进行 transcript cleanup，并生成学习报告
- 用 memory 和 adaptation rules 做更安全的个性化
- 通过 OpenNext、Wrangler 和 Cloudflare Workers 部署

## 技术栈

- Next.js 15 App Router
- React 19
- Tailwind CSS v4
- TypeScript strict mode
- NextAuth
- Google Gemini Live API
- Cloudflare Workers、OpenNext、Wrangler 和 D1

## 本地运行

安装依赖：

```bash
npm install
```

创建本地环境变量文件：

```bash
cp .env.local.example .env.local
```

至少填写这些变量：

```env
GEMINI_API_KEY=
NEXTAUTH_URL=http://localhost:8787
AUTH_SECRET=
AUTH_GOOGLE_ID=
AUTH_GOOGLE_SECRET=
```

构建应用：

```bash
npm run build
```

启动 Cloudflare/OpenNext 本地预览：

```bash
npm run preview
```

本地预览地址：

```text
http://localhost:8787
```

## 测试

运行关键测试：

```bash
npm run test:adaptation
npm run test:memory
npm run test:transcript
npm run test:transcript-cleanup
```

运行 TypeScript 检查：

```bash
npx tsc --noEmit
```

## 部署说明

这个项目的目标运行环境是 Cloudflare Workers，不是传统 Node.js server。本地服务验证建议使用：

```bash
npm run preview
```

生产环境 secret 应该通过 Wrangler 设置，例如：

```bash
npx wrangler secret put GEMINI_API_KEY
```

部署前，请在 `wrangler.jsonc` 里配置你自己的 D1 database。

## 许可证

本项目使用 `AGPL-3.0-only` 开源。

在 AGPL-3.0 条款下，商业使用是允许的。如果你修改了这个软件，并通过网络把修改后的版本提供给用户使用，AGPL 要求你公开对应的源代码。

`Abyss Glow` 这个名称、品牌识别和视觉素材，不等于商标或品牌使用授权。请不要用它们暗示官方背书，也不要运营容易混淆的同类商业服务。

