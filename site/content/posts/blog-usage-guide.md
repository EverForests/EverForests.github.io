---
title: 博客使用指南
date: 2026-12-05T17:54:38+08:00
slug: blog-usage-guide
description: 介绍如何在林知の小窝撰写和发布文章，编辑关于页、友链和相册。
categories:
  - 指南
tags:
  - Hugo
  - 指南
draft: false
---

日常写博客可以在 `EverForest` 项目根目录运行 `./editor.sh`。编辑器默认打开 `http://127.0.0.1:1320/`，可以查看 Markdown 的实时预览。想检查整站效果时，另开一个终端运行 `./preview.sh`，打开 `http://127.0.0.1:1313/`。

## 写一篇文章

1. 点击「新建文章」，填写标题和链接标识，例如 `reading-notes`。发布时间默认使用创建草稿时的上海时间，也可以手动指定。
2. 在左侧写 Markdown，在右侧检查段落、代码块和图片。在「编辑分类和标签」中选择已有项或输入新名称，点「应用」写入文章头部。
3. 用「插入图片」选择文件，也可以粘贴剪贴板中的图片。图片会生成 Markdown 引用，发布时会随引用它的文章提交。
4. 点「保存草稿」可以留到下次继续写。草稿保存在当前浏览器。准备上线时点「一键发布」，等待编辑器显示「已上线」，再打开文章地址检查。

新文章的地址由发布日期和链接标识组成。修改已发布的文章时，保留原有 `date`、`slug` 或 `url`，这样别人收藏的链接仍然有效。需要显示更新日期时，可以调整 `lastmod`，或使用编辑器的「更新时间」选项。

### 直接编辑 Markdown

也可以在 `content/posts/` 新建 `reading-notes.md`。文件顶部是 YAML 信息，两个 `---` 之间填写标题、日期等字段，第二个 `---` 后面写正文。

```markdown
---
title: 读书笔记
date: 2026-12-05T17:00:00+08:00
slug: reading-notes
categories:
  - 指南
tags:
  - Hugo
draft: true
---

## 今天记住了什么

把自己的理解写成一段话。

![Hugo 项目标志](/img/hugo-project.png)
```

示例图片位于 `static/img/hugo-project.png`，正文使用 `/img/hugo-project.png`。从终端添加自己的图片时，可以将文件放进 `static/img/`，再用对应的 `/img/文件名` 引用。

`draft: true` 会将文章保留为本地草稿。要在整站里预览磁盘上的草稿，可以在项目根目录运行以下命令，然后访问 `http://127.0.0.1:1314/`。

```sh
./.tools/hugo server --buildDrafts --bind 127.0.0.1 --port 1314
```

检查完毕后，将 `draft` 改为 `false`，保存并运行 `./public.sh`。脚本会先构建站点，再列出待更新的文件。核对后输入 `y` 即可推送。发布后，首页、归档、分类、标签和搜索索引会随站点一起更新。

## 自定义关于页

在编辑器左侧点「关于」，或者直接打开 `content/about/index.md`。在 Markdown 头部下方写个人简介、正在做的事或联系方式。修改页名可以调整头部的 `title`。保留 `url: /about/` 和已有的 `legacy` 字段，让页面继续使用原地址和布局。

```markdown
## 关于我

我在这里记录正在学的技术和做过的项目。

## 最近在做

- 整理算法笔记
- 给博客补充使用文档
```

在编辑器右侧检查正文和链接，确认后点「一键发布」。直接改文件时，可以先用 `./preview.sh` 检查 [关于页](/about/)，再运行 `./public.sh` 发布。

## 自定义友链

在编辑器左侧点「友链」，或者打开 `content/link/index.md`。在该页面的 YAML 头部找到 `friendGroups`，按下面的结构编辑。移用示例时，合并到现有的 `friendGroups`，保留页面顶部的标题、URL 和模板字段。

```yaml
friendGroups:
  - title: 友情链接
    description: 平时会回访的博客和网站
    links:
      - name: Hugo
        url: https://gohugo.io/
        image: /img/hugo-project.png
        description: 用 Go 编写的静态站点生成器
```

同组增加链接时，在 `links` 下沿用 `- name:` 这一层缩进。新增分组时，复制一整个分组，再填写新的 `title` 和 `links`。每个网站的 `name` 和 `url` 必填，网址以 `https://` 或 `http://` 开头。`image` 可以使用站内路径或图片直链，`description` 写卡片上的简短介绍。在编辑器里给友链插图时，把生成的图片路径填进对应的 `image` 字段。

预览确认分组、头像和网址都能正常显示后发布。上线后可以到 [友链页](/link/) 点开刚修改的卡片。

## 自定义相册和其他栏目

相册入口由 `content/gallery/index.md` 的 `galleryGroups` 管理。可以修改分组标题、说明、封面和目标地址。要更新现有的 OH MY GIRL 相册，在 `content/photo/ohmygirl/index.md` 的 `galleryImages` 里添加图片的 `src` 和说明 `alt`，再用 `./preview.sh` 检查 [相册入口](/gallery/) 和详情页。两类文件正文末尾已有负责渲染的短代码，更新列表时保留它们。

首页列表、归档和分类标签跟随文章信息自动生成。需要调整站点配置、固定链接或部署流程时，可以查阅 [Hugo 配置指南](/2026/12/05/hugo-configuration-guide/)。
