---
title: Hugo 配置指南
date: 2026-12-05T15:46:06+08:00
slug: hugo-configuration-guide
description: 记录林知の小窝的 Hugo 配置、发文方式、旧链接保留与 GitHub Pages 发布流程。
categories:
  - 指南
tags:
  - Hugo
  - 指南
---

林知の小窝用 Hugo 构建。文章用 Markdown 写，Butterfly 的样式和脚本继续负责页面外观。发新文章时只要更新文章源文件，首页、归档、分类、标签和本地搜索都会在构建时更新。

## 本地预览

项目使用 Hugo 0.171。macOS 上可以双击 `预览.command`，也可以在项目根目录运行以下命令。若 Hugo 已安装到 `PATH`，将命令中的 `./.tools/hugo` 替换为 `hugo`。

```sh
./.tools/hugo server --disableFastRender
```

浏览器打开 `http://127.0.0.1:1313/`。文章放在 `content/posts/`，页面模板在 `layouts/`，图片等可以直接访问的资源在 `static/`。站点名称、时区和正式站点地址由 `hugo.toml` 定义，本地预览地址由 `config/development/hugo.toml` 覆盖。

## 写一篇新文章

```sh
./.tools/hugo new content posts/my-first-post.md
```

新文件的头部是文章信息，也叫 front matter。`date` 使用带时区的发布时间。`categories` 用来组织文章，`tags` 用来标注主题。文章准备好后，把 `draft` 设为 `false` 或删掉这个字段。

```yaml
---
title: 我的第一篇文章
date: 2026-12-05T16:00:00+08:00
slug: my-first-post
categories:
  - 指南
tags:
  - Hugo
draft: false
---
```

新文章使用 `/年/月/日/slug/`。不填 `slug` 时使用文件名。已迁移的文章在头部保留了 `url` 字段，例如 `/2024/11/14/acking/DP/Package/`，这样改标题时，原来的书签也能用。已经分享过的新文章如果要改文件名，可以先把原来的 `slug` 或 `url` 写进头部。

## 分类、标签和搜索

`categories` 与 `tags` 各写一项或多项即可。Hugo 会生成[分类总览](/categories/)、[标签总览](/tags/)和每个主题的文章列表。原站已有的地址继续保留，例如 [Search 标签](/tags/Search/)。首页、按年月归档和 `search.xml` 读取同一批已发布文章。

正文支持 Markdown 代码块和行内公式。用成对的 `$` 包住公式，例如 $a^2 + b^2 = c^2$ 会由 MathJax 排版。相册的封面和照片列表分别在 `content/gallery/` 和 `content/photo/`，本地照片在 `static/preview-media/gallery/`。

## 构建和发布

```sh
./.tools/hugo build --cleanDestinationDir
```

构建输出在 `public/`，正式地址是 `https://everforests.github.io/`。沿用原站的 GitHub Pages 分支发布方式时，发布 `public/` 内的文件到 `EverForests/EverForests.github.io` 仓库的 `main` 分支根目录，并保留 `.nojekyll`。发布后可直接验证首页、文章旧链接和站内搜索。

[Hugo 使用文档](https://gohugo.io/getting-started/usage/) · [Hugo 固定链接文档](https://gohugo.io/configuration/permalinks/)
