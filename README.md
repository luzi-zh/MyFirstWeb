# 个人主页（Astro + 水墨素雪 / 墨夜星空交互画卷版）

纯中文个人主页与数字花园，基于 **Astro + Tailwind CSS** 构建。融合中国水墨雪山与璀璨星河意境，支持全站互动星空/飘雪 Canvas、日夜水墨扩散转场、流光玻璃卡片、本地 Markdown/MDX 写作、KaTeX 数学公式、Shiki 明暗双主题代码高亮、吸顶目录 (TOC)、分类标签归档与 Giscus 评论区。

## 快速开始

```bash
# 安装依赖
npm install

# 启动本地开发预览（默认 http://localhost:4321）
npm run dev

# 类型与模板检查
npm run check

# 构建纯静态产物到 dist/
npm run build
```

## 日常修改与内容维护

### 1. 修改个人信息、题词与社交链接
打开 [`src/config/site.ts`](src/config/site.ts)，集中修改：
- `siteTitle`、`siteSubtitle`、`heroPoeticLine`（首屏右侧竖排题词）、`sealText`（朱砂印章文字）
- `author`（姓名、身份描述、关注领域、地点、个人简介、邮箱）
- `socials`、`footerNote`

### 2. 替换首屏主题画作
两幅首屏意境画作存放于 `public/images/`，直接替换同名文件即可：
- 日间「水墨素雪」：`public/images/hero-ink-snow.png`
- 夜间「墨夜星河」：`public/images/hero-starry-ink.png`

### 3. 发布新博客文章
在 `src/content/blog/` 下新建 `.md` 或 `.mdx` 文件，支持行内/块级 KaTeX 公式、`> [!NOTE]` / `> [!TIP]` / `> [!IMPORTANT]` / `> [!WARNING]` 提示块与 GFM 脚注。

### 4. 添加项目、碎碎念与更新近况
- **项目**：在 `src/content/projects/` 新增 `.md` 文件（`kind` 支持 `核心探索`、`开源工具`、`创意实验`）。
- **碎碎念**：在 `src/content/moments/` 新增 `.md` 文件，填写 `pubDate`、`mood`、`location` 与正文即可。
- **近况 (/now)**：直接编辑 `src/content/now/current.md` 并更新 `updatedDate`。

### 5. 开启 Giscus 评论区
在 GitHub 仓库开启 Discussions 并于 [giscus.app/zh-CN](https://giscus.app/zh-CN) 获取配置参数，填入 `src/config/site.ts` 的 `giscus` 字段并将 `enabled` 设为 `true`。
