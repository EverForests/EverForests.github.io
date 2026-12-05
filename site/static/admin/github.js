const owner = 'EverForests';
const repository = 'EverForests.github.io';
const branch = 'main';
const api = 'https://api.github.com';
const repoPath = `/repos/${owner}/${repository}`;
const branchPath = `${repoPath}/git/ref/heads/${branch}`;
const updatePath = `${repoPath}/git/refs/heads/${branch}`;
const sourcePrefix = 'site/';
const uploadsPrefix = 'static/img/uploads/';
const imageSizeLimit = 10 * 1024 * 1024;
const articleSizeLimit = 1024 * 1024;
const markdownPages = new Set(['content/about/index.md', 'content/link/index.md']);

function failure(code, message, status) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function responseError(response) {
    const { status } = response;
    if (status === 429 || (status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
        return failure('rate-limited', 'GitHub API 请求次数达到上限，请稍后重试。', status);
    }
    if (status === 401) {
        return failure('auth', 'GitHub 令牌无效或已过期，请重新连接。', status);
    }
    if (status === 403) {
        return failure('permission', 'GitHub 未授予此操作权限，请核对令牌的 Contents 读写权限和仓库规则。', status);
    }
    if (status === 404) {
        return failure('missing', 'GitHub 找不到所需的文件或仓库，请核对路径及令牌授权。', status);
    }
    if (status === 409) {
        return failure('conflict', 'GitHub 检测到版本冲突，请保留草稿并重新读取仓库。', status);
    }
    if (status === 422) {
        return failure('validation', 'GitHub 未接受这次操作，请检查当前分支的保护规则或文件内容。', status);
    }
    return failure('server', `GitHub 请求失败（HTTP ${status}），请稍后重试。`, status);
}

function shaOf(value) {
    if (typeof value !== 'string' || !/^[a-f0-9]{40}$/.test(value)) {
        throw failure('response', 'GitHub 返回了无法识别的版本信息。');
    }
    return value;
}

function safePath(path) {
    return typeof path === 'string'
        && !/[\\\u0000-\u001f\u007f]/u.test(path)
        && path.split('/').every(segment => segment && !segment.startsWith('.'));
}

function isMarkdownPath(path) {
    return safePath(path) && (markdownPages.has(path)
        || (path.startsWith('content/posts/') && !path.endsWith('/_index.md') && /[^/]\.md$/i.test(path)));
}

function normalizedPath(path) {
    return path.normalize('NFC').toLowerCase();
}

function regularFile(entry) {
    return entry?.type === 'blob' && (entry.mode === '100644' || entry.mode === '100755');
}

function assertDirectories(entries, path) {
    const segments = path.split('/');
    for (let end = 1; end < segments.length; end += 1) {
        const parent = entries.get(segments.slice(0, end).join('/'));
        if (parent && parent.type !== 'tree') {
            throw failure('conflict', '目标目录与仓库里的现有文件冲突，请刷新后重试。');
        }
    }
}

function toBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunks = [];
    for (let start = 0; start < bytes.length; start += 8192) {
        chunks.push(String.fromCharCode(...bytes.subarray(start, start + 8192)));
    }
    return btoa(chunks.join(''));
}

function hasPrefix(bytes, signature) {
    return signature.every((value, index) => value === bytes[index]);
}

async function checkImage(image) {
    const { path, blob } = image ?? {};
    if (typeof path !== 'string' || !path.startsWith(uploadsPrefix)
        || !/^[a-z0-9][a-z0-9._-]*\.(png|jpe?g|gif|webp)$/i.test(path.slice(uploadsPrefix.length))) {
        throw failure('validation', '图片文件名或格式不受支持。请选择 PNG、JPEG、GIF 或 WebP 图片。');
    }
    if (!(blob instanceof Blob) || blob.size === 0 || blob.size > imageSizeLimit) {
        throw failure('validation', '每张图片必须小于或等于 10 MB，并且包含有效内容。');
    }
    const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const extension = path.split('.').at(-1).toLowerCase();
    const ascii = new TextDecoder().decode(header);
    const valid = {
        png: hasPrefix(header, [137, 80, 78, 71, 13, 10, 26, 10]),
        jpg: hasPrefix(header, [255, 216, 255]),
        jpeg: hasPrefix(header, [255, 216, 255]),
        gif: ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a'),
        webp: ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP',
    };
    if (!valid[extension]) {
        throw failure('validation', '图片内容与扩展名不匹配，请重新选择图片。');
    }
}

export class GitHubBlog {
    #token = null;
    #session = 0;
    #fetch;

    constructor(fetchImpl = (...args) => globalThis.fetch(...args)) {
        this.#fetch = fetchImpl;
    }

    async #request(path, { method = 'GET', token = null, data } = {}) {
        const headers = { Accept: 'application/vnd.github+json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (data !== undefined) headers['Content-Type'] = 'application/json';
        let response;
        try {
            response = await this.#fetch(`${api}${path}`, {
                method,
                headers,
                body: data === undefined ? undefined : JSON.stringify(data),
                credentials: 'omit',
                redirect: 'error',
                cache: 'no-store',
                signal: AbortSignal.timeout(60000),
            });
        } catch {
            throw failure('network', '无法连接 GitHub，请检查网络后重试。');
        }
        if (!response.ok) throw responseError(response);
        try {
            return await response.json();
        } catch {
            throw failure('response', 'GitHub 返回了无法读取的响应，请稍后重试。');
        }
    }

    async connect(token) {
        const credential = typeof token === 'string' ? token.trim() : '';
        if (!credential || /\s/u.test(credential)) {
            throw failure('auth', '请输入有效的 GitHub 个人访问令牌。');
        }
        this.disconnect();
        const session = this.#session;
        const [user, repo] = await Promise.all([
            this.#request('/user', { token: credential }),
            this.#request(repoPath, { token: credential }),
        ]);
        if (repo.full_name?.toLowerCase() !== `${owner}/${repository}`.toLowerCase()
            || repo.permissions?.push !== true || !user.login) {
            throw failure('permission', '此 GitHub 账号没有博客仓库的写入权限。');
        }
        if (session !== this.#session) {
            throw failure('auth', '这次 GitHub 连接已取消，请重新尝试。');
        }
        this.#token = credential;
        return { login: user.login };
    }

    disconnect() {
        this.#token = null;
        this.#session += 1;
    }

    async #head(token) {
        const reference = await this.#request(branchPath, { token });
        return shaOf(reference.object?.sha);
    }

    async #snapshot(token) {
        const head = await this.#head(token);
        const commit = await this.#request(`${repoPath}/git/commits/${head}`, { token });
        const baseTree = shaOf(commit.tree?.sha);
        const { tree, truncated } = await this.#request(`${repoPath}/git/trees/${baseTree}?recursive=1`, { token });
        if (!Array.isArray(tree) || truncated) {
            throw failure('response', 'GitHub 未返回完整文件列表，当前版本无法安全编辑。');
        }
        const entries = new Map(tree.map(entry => [entry.path, entry]));
        if (entries.get('site/content')?.type !== 'tree') {
            throw failure('missing', '仓库里的 Hugo 源码还没有发布到在线编辑目录。');
        }
        return { head, baseTree, entries };
    }

    async load() {
        const { head, entries } = await this.#snapshot(this.#token);
        const files = [];
        for (const [path, entry] of entries) {
            if (!path.startsWith(sourcePrefix) || !regularFile(entry)) continue;
            const relative = path.slice(sourcePrefix.length);
            if (isMarkdownPath(relative)) files.push({ path: relative, sha: shaOf(entry.sha) });
        }
        files.sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
        return { head, files };
    }

    async read(file) {
        if (!isMarkdownPath(file?.path)) throw failure('validation', '这个文件不在在线编辑范围内。');
        const sha = shaOf(file.sha);
        const blob = await this.#request(`${repoPath}/git/blobs/${sha}`, { token: this.#token });
        if (blob.encoding !== 'base64' || typeof blob.content !== 'string') {
            throw failure('response', 'GitHub 返回了无法读取的 Markdown 文件。');
        }
        try {
            const bytes = Uint8Array.from(atob(blob.content), char => char.charCodeAt(0));
            return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
            throw failure('response', 'Markdown 文件不是有效的 UTF-8 文本。');
        }
    }

    #assertSession(session) {
        if (session !== this.#session || !this.#token) {
            throw failure('auth', '本次连接已退出，请重新连接 GitHub 后发布。');
        }
    }

    async #updateBranch(token, oldHead, commitSha) {
        try {
            const ref = await this.#request(updatePath, {
                method: 'PATCH', token, data: { sha: commitSha, force: false },
            });
            if (ref.object?.sha !== commitSha) {
                throw failure('response', 'GitHub 未确认发布提交。');
            }
        } catch (error) {
            if (!['conflict', 'validation', 'network', 'server', 'response'].includes(error.code)) throw error;
            let observedHead;
            try {
                observedHead = await this.#head(token);
            } catch {
                if (['network', 'server', 'response'].includes(error.code)) {
                    throw failure('network', '暂时无法确认发布结果。请先刷新仓库版本，再决定是否重试。');
                }
                throw error;
            }
            if (observedHead === commitSha) return;
            if (observedHead !== oldHead) {
                throw failure('conflict', '发布期间仓库已更新，请保留草稿并重新读取仓库。');
            }
            throw error;
        }
    }

    async publish({ path, baseSha = null, text, images = [], message }) {
        const token = this.#token;
        const session = this.#session;
        this.#assertSession(session);
        if (!isMarkdownPath(path) || typeof text !== 'string' || !text.trim()
            || new Blob([text]).size > articleSizeLimit || !Array.isArray(images)) {
            throw failure('validation', '请提供有效的 Markdown 文件，单篇文章请控制在 1 MB 内。');
        }
        if (baseSha !== null) shaOf(baseSha);
        for (const image of images) await checkImage(image);

        const { head, baseTree, entries } = await this.#snapshot(token);
        const target = sourcePrefix + path;
        const existing = entries.get(target);
        if ((existing && !regularFile(existing)) || (existing?.sha ?? null) !== baseSha) {
            throw failure('conflict', '这份内容在 GitHub 上已有更新，请保留草稿并重新加载文件。');
        }
        const usedPaths = new Set(Array.from(entries.keys(), normalizedPath));
        if (!existing && usedPaths.has(normalizedPath(target))) {
            throw failure('conflict', '已有同名文件，请改用其他文章文件名。');
        }
        assertDirectories(entries, target);
        for (const { path: image } of images) {
            const imageTarget = sourcePrefix + image;
            const key = normalizedPath(imageTarget);
            assertDirectories(entries, imageTarget);
            if (usedPaths.has(key)) {
                throw failure('conflict', '图片文件名已被使用，请重新插入这张图片。');
            }
            usedPaths.add(key);
        }

        this.#assertSession(session);
        const textBlob = await this.#request(`${repoPath}/git/blobs`, {
            method: 'POST', token, data: { content: text, encoding: 'utf-8' },
        });
        const fileSha = shaOf(textBlob.sha);
        if (!images.length && fileSha === baseSha) {
            return { sha: head, fileSha, url: `https://github.com/${owner}/${repository}/commit/${head}`, unchanged: true };
        }
        const changes = [{ path: target, mode: existing?.mode ?? '100644', type: 'blob', sha: fileSha }];
        for (const { path: image, blob } of images) {
            const content = toBase64(await blob.arrayBuffer());
            this.#assertSession(session);
            const data = await this.#request(`${repoPath}/git/blobs`, {
                method: 'POST', token, data: { content, encoding: 'base64' },
            });
            changes.push({ path: sourcePrefix + image, mode: '100644', type: 'blob', sha: shaOf(data.sha) });
        }
        this.#assertSession(session);
        const tree = await this.#request(`${repoPath}/git/trees`, {
            method: 'POST', token, data: { base_tree: baseTree, tree: changes },
        });
        this.#assertSession(session);
        const commit = await this.#request(`${repoPath}/git/commits`, {
            method: 'POST', token,
            data: {
                message: (typeof message === 'string' && message.trim()) || '通过在线编辑器更新博客',
                tree: shaOf(tree.sha),
                parents: [head],
            },
        });
        const sha = shaOf(commit.sha);
        this.#assertSession(session);
        await this.#updateBranch(token, head, sha);
        return { sha, fileSha, url: `https://github.com/${owner}/${repository}/commit/${sha}` };
    }
}
