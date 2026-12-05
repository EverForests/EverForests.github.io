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

## 浏览器编辑

本地预览打开 [内容编辑](http://127.0.0.1:1313/admin/)。可以打开现有文章或新建 Markdown，左侧编辑，右侧实时预览。图片可以选择上传，也可以从剪贴板粘贴。预览文档、修改和待上传图片保存在当前浏览器。

在编辑器左侧切换「友链」和「关于」。关于页直接编辑 Markdown 正文。友链使用 Markdown 文件头部的 `friendGroups`，每个分组下的 `links` 包含 `name`、`url`、`image` 和 `description`。

线上打开 `/admin/` 后，点击「连接 GitHub」，使用只授予 `EverForests/EverForests.github.io` 的细粒度令牌，并将该仓库的 Contents 权限设为读写。令牌仅保留在本次页面会话的内存里。点击「发布到博客」后，Markdown 和正文引用的本地图片会合在同一个提交，冲突时保留本地草稿供核对。

## 发布到原站

在线编辑使用原仓库 `EverForests/EverForests.github.io` 的 `main` 分支。Hugo 源码放在仓库的 `site/` 目录，仓库根目录的 `.github/workflows/pages.yml` 会构建并部署到 `https://everforests.github.io/`。仓库 Pages 设置的发布来源应为 GitHub Actions。每次在线编辑提交后可从编辑器查看构建进度。

手动检查生产构建时可以运行 `./.tools/hugo build --cleanDestinationDir`。生成结果保存在 `public/`。

macOS Apple Silicon 可使用项目内的 `./.tools/hugo`。其他平台使用对应平台的 Hugo 0.171。
