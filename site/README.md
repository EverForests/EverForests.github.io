# 林知の小窝 · Hugo

在访达双击 `预览.command` 打开本地站点。默认地址为 `http://127.0.0.1:1313/`。在终端按 `Control-C` 可以停止预览。

| 页面 | 预览路径 |
| --- | --- |
| 首页 | `/` |
| 归档 | `/archives/` |
| 分类与标签 | `/categories/`、`/tags/` |
| Hugo 配置指南 | `/2026/12/05/hugo-configuration-guide/` |
| 公式示例 | `/2024/06/10/test/` |
| 相册入口 | `/gallery/` |
| OH MY GIRL 相册 | `/photo/ohmygirl/` |
| 保留大小写的文章链接 | `/2024/11/14/acking/DP/Package/` |

## 写文章

在项目目录里运行 `./.tools/hugo new content posts/my-post.md`，或直接在 `content/posts/` 新建 Markdown 文件。写好后去掉 `draft: true` 或改为 `draft: false`。构建会自动更新首页及分页、按年和按月归档、本地搜索索引、分类页、标签页及侧栏统计。

旧文章头部的 `url` 保留原站路径。新文章默认使用 `/年/月/日/slug/`，其中 `slug` 默认取自文件名，也可以在文章头部显式指定。相册信息在 `content/gallery/` 和 `content/photo/`，照片保存在 `static/preview-media/gallery/`。旧分类和标签地址保留原来的大小写和中文路径，例如 `/tags/Search/`。

## 本地编辑器

在访达双击 `编辑博客.command`，或在目录内运行 `./编辑博客.command`。默认在 `http://127.0.0.1:1320/` 打开。可以编辑和新建 Markdown 文章、查看实时预览、选择或粘贴图片，也可以在左侧切换友链和关于页。草稿保存在本机浏览器，发布前可以继续修改。

点击「一键发布」会在本机创建 Git 提交，通过现有 SSH 登录推送到 `EverForests/EverForests.github.io` 的 `main` 分支。文章和引用的图片一起提交，GitHub Actions 根据 `site/` 构建并部署到 [原博客地址](https://everforests.github.io/)。编辑器会显示推送和上线进度。

友链使用 Markdown 头部的 `friendGroups`，每个分组的 `links` 包含 `name`、`url`、`image` 和 `description`。关于页直接编辑 Markdown 正文。

本地编辑器启动后只监听 `127.0.0.1`，默认端口可用环境变量 `EVERFOREST_EDITOR_PORT` 覆盖。正在运行的终端按 `Control-C` 可退出。

## 构建检查

运行 `./.tools/hugo build --cleanDestinationDir` 可以检查本地生产构建，生成结果在 `public/`。macOS Apple Silicon 可使用项目内的 `./.tools/hugo`，其他平台使用对应平台的 Hugo 0.171。
