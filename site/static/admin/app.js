import { GitHubBlog } from './github.js';
import { createArticle, parseDocument, validateDocument } from './document.js';
import { renderPreview } from './preview.js';
import { readDrafts, writeDraft, removeDraft } from './drafts.js';

const $ = (id) => document.getElementById(id);
const source = $('source');
const github = new GitHubBlog();
const siteRepository = 'https://github.com/EverForests/EverForests.github.io';
const fixedPages = {
  friends: { path: 'content/link/index.md', title: '友链' },
  about: { path: 'content/about/index.md', title: '关于' },
};
const imageTypes = new Map([
  ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/gif', 'gif'], ['image/webp', 'webp'],
]);
const maximumImageBytes = 10 * 1024 * 1024;
const files = new Map();
const catalog = new Map();
const localDocuments = new Map();
const drafts = new Map();
const pendingUrls = new Map();
let current;
let connection;
let view = 'articles';
let opening = 0;
let publishing = false;
let previewTimer;
let draftTimer;
let persistQueue = Promise.resolve();
let watchPromise;

function setStatus(message, tone = '', link) {
  const element = $('status');
  element.textContent = message;
  element.dataset.tone = tone;
  if (link) {
    const anchor = document.createElement('a');
    anchor.href = link.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = link.title;
    element.append(' ', anchor);
  }
}

function setDialogError(id, message = '') {
  $(id).textContent = message;
  $(id).hidden = !message;
}

function titleFor(path, text) {
  if (text) {
    try {
      const { fields } = parseDocument(text);
      if (typeof fields.title === 'string' && fields.title.trim()) return fields.title.trim();
    } catch {
      // Keep the last readable title while YAML is partly edited.
    }
  }
  return catalog.get(path.normalize('NFC'))?.title ?? path.split('/').at(-1).replace(/\.md$/i, '');
}

function documentKind(path) {
  if (path === fixedPages.friends.path) return 'friends';
  if (path === fixedPages.about.path) return 'about';
  return 'article';
}

function renderList() {
  const panel = $('article-list');
  const query = $('article-filter').value.trim().toLowerCase();
  const paths = [...new Set([...files.keys(), ...drafts.keys(), ...localDocuments.keys()])].filter((path) => path.startsWith('content/posts/'));
  paths.sort((a, b) => (catalog.get(b.normalize('NFC'))?.date ?? '9999').localeCompare(catalog.get(a.normalize('NFC'))?.date ?? '9999'));
  const buttons = [];
  for (const path of paths) {
    const draft = drafts.get(path);
    const title = titleFor(path, draft?.text);
    if (query && !`${title} ${path}`.toLowerCase().includes(query)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.path = path;
    button.title = title;
    button.setAttribute('aria-current', String(current?.path === path));
    const label = document.createElement('span');
    label.textContent = title;
    button.append(label);
    if (draft) {
      const detail = document.createElement('small');
      detail.textContent = '本地草稿';
      button.append(detail);
    }
    buttons.push(button);
  }
  if (!buttons.length) {
    const empty = document.createElement('p');
    empty.className = 'sidebar-message';
    empty.textContent = query ? '找不到匹配的文章。' : '暂无可读取的文章。';
    buttons.push(empty);
  }
  panel.replaceChildren(...buttons);
}

function setView(next) {
  view = next;
  for (const kind of ['articles', 'friends', 'about']) {
    const button = $(`manage-${kind}`);
    if (kind === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  $('articles-panel').hidden = view !== 'articles';
}

function imageUrl(path) {
  return '/' + path.slice('static/'.length);
}

function renderUploads() {
  const area = $('uploads');
  area.hidden = !current?.images.length;
  area.replaceChildren();
  if (area.hidden) return;
  for (const image of current.images) {
    const row = document.createElement('p');
    const reference = imageUrl(image.path);
    row.textContent = `${image.name ?? image.path.split('/').at(-1)} · ${current.text.includes(reference) ? '发布时上传' : '未引用，发布时跳过'}`;
    area.append(row);
  }
}

function refreshPreview() {
  if (!current) return;
  $('document-title').textContent = titleFor(current.path, current.text);
  for (const image of current.images) {
    if (!pendingUrls.has(image.path)) pendingUrls.set(image.path, URL.createObjectURL(image.blob));
  }
  const images = current.images.map((image) => ({ path: image.path, url: pendingUrls.get(image.path) }));
  renderPreview($('preview-content'), { kind: documentKind(current.path), text: current.text, images });
  renderUploads();
}

function updateWorkspace() {
  $('empty-state').hidden = Boolean(current);
  $('workspace').hidden = !current;
  source.disabled = publishing;
  $('insert-image').disabled = publishing;
  $('draft-save').disabled = publishing;
  $('publish').disabled = publishing;
  $('connect').disabled = publishing;
  if (!current) return;
  source.value = current.text;
  $('document-path').textContent = current.path;
  $('friends-help').hidden = documentKind(current.path) !== 'friends';
  refreshPreview();
  renderList();
}

function saveCurrent(showFeedback = false) {
  clearTimeout(draftTimer);
  if (!current) return Promise.resolve();
  const draft = { ...current, images: current.images.slice(), updatedAt: new Date().toISOString() };
  const changed = draft.originalText === null || draft.text !== draft.originalText || draft.images.length > 0;
  if (changed) drafts.set(draft.path, draft);
  else drafts.delete(draft.path);
  persistQueue = persistQueue.catch(() => {}).then(async () => {
    if (changed) await writeDraft(draft);
    else await removeDraft(draft.path);
  });
  return persistQueue.then(() => {
    if (showFeedback) setStatus(changed ? '草稿已保存到这个浏览器。' : '当前内容与已读取版本一致。');
  }).catch(() => {
    setStatus('这个浏览器无法写入草稿。当前内容仍在本页，请先复制备份。','error');
  });
}

function applySourceInput() {
  if (!current || publishing) return;
  current.text = source.value;
  clearTimeout(previewTimer);
  clearTimeout(draftTimer);
  previewTimer = setTimeout(refreshPreview, 180);
  draftTimer = setTimeout(() => { saveCurrent(); }, 380);
}

async function openDocument(path) {
  if (publishing || current?.path === path) return;
  const turn = ++opening;
  await saveCurrent();
  if (turn !== opening) return;
  const draft = drafts.get(path);
  const file = files.get(path);
  try {
    let selected = draft;
    if (!selected) {
      setStatus('正在读取 Markdown…');
      if (file) {
        const text = await github.read(file);
        selected = { path, text, originalText: text, baseSha: file.sha, images: [] };
      } else if (localDocuments.has(path)) {
        const text = localDocuments.get(path);
        selected = { path, text, originalText: text, baseSha: null, images: [], previewOnly: true };
      } else throw new Error('在线源码暂不可读取。请刷新后重试。');
    }
    if (turn !== opening) return;
    for (const url of pendingUrls.values()) URL.revokeObjectURL(url);
    pendingUrls.clear();
    current = { ...selected, images: selected.images.slice() };
    const kind = documentKind(path);
    setView(kind === 'article' ? 'articles' : kind);
    updateWorkspace();
    if (draft && draft.baseSha !== null && file?.sha !== draft.baseSha) {
      setStatus('已打开本地草稿。GitHub 上存在其他版本，发布前请先核对改动。','error');
    } else if (current.previewOnly) setStatus('本地预览模式。修改可以保存为浏览器草稿。');
    else setStatus(draft ? '已打开这个浏览器里的草稿。' : '');
  } catch (error) {
    if (turn === opening) setStatus(error.message, 'error');
  }
}

async function loadRepository() {
  const snapshot = await github.load();
  files.clear();
  for (const file of snapshot.files) files.set(file.path, file);
  renderList();
}

function altText(name) {
  return name.replace(/\.[^.]+$/u,'').replace(/[\\[\]\\\r\n]/gu,' ').trim() || '图片';
}

async function insertImages(list) {
  if (!current || publishing || !list.length) return;
  const owner = current;
  const additions = [];
  let bytes = owner.images.reduce((sum, item) => sum + item.blob.size, 0);
  try {
    for (const blob of list) {
      const extension = imageTypes.get(blob.type);
      if (!extension || !blob.size || blob.size > maximumImageBytes) {
        throw new Error('请选择 PNG、JPEG、GIF 或 WebP 图片，单张不能超过 10 MB。');
      }
      bytes += blob.size;
      if (bytes > 40 * 1024 * 1024) throw new Error('这一篇文章的待上传图片合计不能超过 40 MB。');
      const path = `static/img/uploads/${crypto.randomUUID()}.${extension}`;
      const name = blob.name || '剪贴板图片';
      additions.push({ path, name, blob });
    }
    if (owner !== current) return;
    current.images.push(...additions);
    const friends = documentKind(current.path) === 'friends';
    const references = additions.map(({ path, name }) => friends ? imageUrl(path) : `![${altText(name)}](${imageUrl(path)})`);
    const text = friends ? references.join('\n') : `\n${references.join('\n\n')}\n`;
    source.setRangeText(text, source.selectionStart, source.selectionEnd, 'end');
    applySourceInput();
    await saveCurrent();
    refreshPreview();
    source.focus();
    setStatus(friends ? '图片路径已插入。请放到相应的 image 字段。' : '图片已插入，发布时会与 Markdown 一起上传。');
  } catch (error) {
    setStatus(error.message,'error');
  }
}

function beginPublish() {
  if (!current || publishing) return;
  try {
    if (current.previewOnly) throw new Error('这份草稿来自本地预览。请从线上编辑器打开 GitHub 上的版本再发布。');
    validateDocument({ kind: documentKind(current.path), text: current.text, originalText: current.originalText, path: current.path });
    if (!connection) {
      $('connect-dialog').showModal();
      return;
    }
    const count = current.images.filter((image) => current.text.includes(imageUrl(image.path))).length;
    $('publish-summary').textContent = `将《${titleFor(current.path,current.text)}》${count ? `和 ${count} 张图片` : ''}提交到公开仓库，并重建博客。`;
    $('publish-dialog').showModal();
  } catch (error) {
    setStatus(error.message,'error');
  }
}

async function checkDeployment(sha) {
  const thisWatch = {};
  watchPromise = thisWatch;
  for (let attempt = 0; attempt < 24 && watchPromise === thisWatch; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 8000));
    try {
      const response = await fetch(`./revision.txt?commit=${encodeURIComponent(sha)}`, { cache: 'no-store' });
      if (response.ok && (await response.text()).trim() === sha && watchPromise === thisWatch) {
        setStatus('GitHub Pages 已上线这次编辑。','',{url: '/', title:'查看博客 ↗'});
        return;
      }
    } catch {
      // A temporary network failure should not erase the confirmed Git commit.
    }
  }
}

async function publish() {
  if (publishing || !connection || !current) return;
  $('publish-dialog').close();
  const document = current;
  const images = document.images.filter(({ path }) => document.text.includes(imageUrl(path)));
  publishing = true;
  updateWorkspace();
  setStatus('正在提交 Markdown 和图片…');
  try {
    await saveCurrent();
    const result = await github.publish({
      path: document.path, baseSha: document.baseSha, text: document.text, images,
      message: `Update blog content: ${titleFor(document.path,document.text)}`,
    });
    document.baseSha = result.fileSha;
    document.originalText = document.text;
    files.set(document.path,{path: document.path, sha: result.fileSha});
    document.images = document.images.filter((image) => !images.includes(image));
    for (const image of images) {
      if (pendingUrls.has(image.path)) URL.revokeObjectURL(pendingUrls.get(image.path));
      pendingUrls.delete(image.path);
    }
    catalog.set(document.path.normalize('NFC'), { title: titleFor(document.path,document.text), date: new Date().toISOString().slice(0,10) });
    await saveCurrent();
    if (result.unchanged) setStatus('GitHub 上已经是这个版本。','',{url: result.url, title:'查看提交 ↗'});
    else {
      setStatus('已提交到 GitHub，正在等待 GitHub Pages 构建。','',{url: `${siteRepository}/actions`, title:'查看构建 ↗'});
      checkDeployment(result.sha);
    }
  } catch (error) {
    setStatus(error.message,'error');
  } finally {
    publishing = false;
    updateWorkspace();
  }
}

$('connect').addEventListener('click', () => {
  if (connection) {
    github.disconnect();
    connection = null;
    $('connect').textContent = '连接 GitHub';
    setStatus('本次 GitHub 会话已退出。');
  } else {
    setDialogError('connect-error');
    $('connect-dialog').showModal();
  }
});
$('connect-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const field = $('github-token');
  const button = $('connect-confirm');
  const token = field.value;
  field.value = '';
  button.disabled = true;
  try {
    connection = await github.connect(token);
    $('connect').textContent = `退出 ${connection.login}`;
    $('connect-dialog').close();
    setStatus(`已连接 GitHub 账号 ${connection.login}。`);
    await loadRepository();
  } catch (error) {
    if ($('connect-dialog').open) setDialogError('connect-error', error.message);
    else setStatus(error.message,'error');
  } finally {
    button.disabled = false;
  }
});
$('connect-dialog').addEventListener('close', () => { $('github-token').value = ''; });
$('article-filter').addEventListener('input', renderList);
$('article-list').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-path]');
  if (button) openDocument(button.dataset.path);
});
$('manage-articles').addEventListener('click', () => { if (!publishing) setView('articles'); });
$('manage-about').addEventListener('click', () => openDocument(fixedPages.about.path));
$('manage-friends').addEventListener('click', () => openDocument(fixedPages.friends.path));
$('new-article').addEventListener('click', () => {
  if (publishing) return;
  $('new-form').reset();
  setDialogError('new-error');
  $('new-dialog').showModal();
});
$('new-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const draft = createArticle($('new-title').value, $('new-slug').value);
    if (files.has(draft.path) || drafts.has(draft.path)) throw new Error('已有同名文章，请换一个链接标识。');
    const data = { ...draft, originalText: null, baseSha: null, images: [], updatedAt: new Date().toISOString() };
    drafts.set(draft.path, data);
    await writeDraft(data).catch(() => {});
    $('new-dialog').close();
    await openDocument(draft.path);
    source.focus();
    source.setSelectionRange(source.value.length, source.value.length);
  } catch (error) {
    setDialogError('new-error', error.message);
  }
});
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => $(button.dataset.close).close());
}
for (const button of document.querySelectorAll('.mobile-toggle button')) {
  button.addEventListener('click', () => {
    $('editor-grid').dataset.view = button.dataset.view;
    for (const other of button.parentElement.children) other.setAttribute('aria-pressed', String(other === button));
  });
}
source.addEventListener('input', applySourceInput);
source.addEventListener('paste', (event) => {
  const images = [...(event.clipboardData?.files ?? [])].filter((file) => imageTypes.has(file.type));
  if (images.length) {
    event.preventDefault();
    insertImages(images);
  }
});
$('insert-image').addEventListener('click', () => $('image-input').click());
$('image-input').addEventListener('change', (event) => {
  insertImages([...event.target.files]);
  event.target.value = '';
});
$('draft-save').addEventListener('click', () => { saveCurrent(true); renderList(); });
$('publish').addEventListener('click', beginPublish);
$('publish-confirm').addEventListener('click', publish);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveCurrent(); });

async function initialize() {
  const results = await Promise.allSettled([
    fetch('./catalog.json').then((response) => {
      if (!response.ok) throw new Error('无法读取文章标题。');
      return response.json();
    }).then((articles) => {
      for (const article of articles) catalog.set(article.path.normalize('NFC'),article);
    }),
    readDrafts().then((saved) => { for (const draft of saved) drafts.set(draft.path,draft); }),
    loadRepository(),
  ]);
  if (results[2].status === 'rejected' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
    try {
      const response = await fetch('./local-documents.json');
      if (response.ok) for (const [path, text] of Object.entries(await response.json())) localDocuments.set(path, text);
    } catch {}
  }
  renderList();
  if (localDocuments.size) setStatus('本地预览已载入，草稿保存在当前浏览器。');
  else if (results[2].status === 'rejected') setStatus(results[2].reason.message,'error');
  else if (results[1].status === 'rejected') setStatus('浏览器暂时无法读取本地草稿。','error');
}

if (window.top === window.self) initialize();
else setStatus('请在独立浏览器标签页打开内容编辑。','error');
