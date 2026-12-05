import { isFriendImage, isFriendPage, isWebUrl, parseDocument } from './document.js';

const mathPath = '/preview-deps/npm/mathjax@3.2.2/es5/tex-mml-chtml.js';
const fallbackAvatar = '/img/friend_404.gif';
const previewImages = new WeakMap();
const previewVersions = new WeakMap();
let parser;
let mathLoader;
let mathQueue = Promise.resolve();

function valueOf(mapping, name) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) return undefined;
  const key = Object.keys(mapping).find((key) => key.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : mapping[key];
}

function escapeHtml(text) {
  return text.replace(/[&<>]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]);
}

function mathExtension(name, level, opener, match, tag) {
  return {
    name,
    level,
    start(source) {
      return source.match(opener)?.index;
    },
    tokenizer(source) {
      const formula = source.match(match);
      return formula && { type: name, raw: formula[0], text: formula[0].trim() };
    },
    renderer(token) {
      return `<${tag} class="preview-math-source">${escapeHtml(token.text)}</${tag}>`;
    },
  };
}

function markdownParser() {
  if (!parser) {
    const Marked = globalThis.marked?.Marked;
    if (!Marked) throw new Error('Markdown 渲染组件未加载，请刷新此页面。');
    parser = new Marked({
      gfm: true,
      breaks: true,
      extensions: [
        mathExtension('previewBlockMath', 'block', /^(?:\$\$|\\\[)/m,
          /^(?:\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])[ \t]*(?:\r?\n|$)/, 'div'),
        mathExtension('previewInlineMath', 'inline', /\$|\\\(/,
          /^(?:\$(?![$\s])(?:\\[^\r\n]|[^$\\\r\n])+?\$(?![$\d])|\\\([^\r\n]+?\\\))/, 'span'),
      ],
    });
  }
  return parser;
}

function sanitizeMarkdown(text) {
  if (!globalThis.DOMPurify?.sanitize) throw new Error('预览安全组件未加载，请刷新此页面。');
  return globalThis.DOMPurify.sanitize(markdownParser().parse(text), {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['iframe', 'form', 'textarea', 'button', 'select', 'style', 'video', 'audio', 'object', 'embed'],
    FORBID_ATTR: ['style', 'srcset', 'ping', 'name', 'id', 'autofocus', 'contenteditable', 'formaction', 'download', 'accesskey'],
    ALLOW_DATA_ATTR: false,
  });
}

function publicImagePath(path) {
  if (typeof path !== 'string') return '';
  const staticPath = path.replace(/^(?:site\/)?static\//, '/');
  return staticPath.startsWith('/img/uploads/') ? staticPath : '';
}

function pendingImages(container, images) {
  const old = previewImages.get(container) ?? new Map();
  const current = new Map();
  for (const image of images) {
    const path = publicImagePath(image.path);
    if (!path) continue;
    if (typeof image.url === 'string' && image.url.startsWith(`blob:${location.origin}/`)) {
      current.set(path, { url: image.url, owned: false });
    } else if (image.blob instanceof Blob) {
      const previous = old.get(path);
      const url = previous?.blob === image.blob ? previous.url : URL.createObjectURL(image.blob);
      current.set(path, { blob: image.blob, url, owned: true });
    }
  }
  for (const [path, image] of old) {
    if (image.owned && current.get(path)?.url !== image.url) URL.revokeObjectURL(image.url);
  }
  previewImages.set(container, current);
  return current;
}

function resolveImage(source, images) {
  if (isFriendImage(source)) {
    return images.get(source)?.url ?? source;
  }
  if (typeof source === 'string' && /^[\w.-][^:\\\s]*$/u.test(source)) {
    return new URL(source, `${location.origin}/`).href;
  }
  return '';
}

function preparePreview(fragment, images) {
  for (const link of fragment.querySelectorAll('a[href]')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  for (const element of fragment.querySelectorAll('input')) {
    if (element.type !== 'checkbox') {
      element.remove();
      continue;
    }
    element.disabled = true;
  }
  for (const image of fragment.querySelectorAll('img')) {
    const source = resolveImage(image.getAttribute('src'), images);
    if (!source) image.removeAttribute('src');
    else {
      image.referrerPolicy = 'no-referrer';
      image.loading = 'lazy';
      image.src = source;
    }
  }
}

function createText(tag, value, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = typeof value === 'string' ? value : '';
  return element;
}

function appendFriendGroups(fragment, groups, images) {
  if (!Array.isArray(groups)) return;
  for (const group of groups) {
    fragment.append(createText('h2', valueOf(group, 'title')));
    const description = valueOf(group, 'description');
    if (description) fragment.append(createText('p', description));
    const links = valueOf(group, 'links');
    if (!Array.isArray(links)) continue;
    const grid = createText('div', '', 'preview-friends');
    for (const link of links) {
      const url = valueOf(link, 'url');
      const anchor = createText(isWebUrl(url) ? 'a' : 'div', '', 'preview-friend');
      if (anchor.tagName === 'A') {
        anchor.href = url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
      }

      const name = valueOf(link, 'name') ?? '';
      const image = document.createElement('img');
      image.className = 'preview-friend-avatar';
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      const source = valueOf(link, 'image');
      image.src = isFriendImage(source) ? resolveImage(source, images) : fallbackAvatar;
      image.addEventListener('error', () => { image.src = fallbackAvatar; }, { once: true });
      anchor.append(image, createText('strong', name));
      const byline = valueOf(link, 'description');
      if (byline) anchor.append(createText('span', byline, 'preview-friend-description'));
      grid.append(anchor);
    }
    fragment.append(grid);
  }
}

function loadMathJax() {
  if (!mathLoader) {
    mathLoader = new Promise((resolve, reject) => {
      globalThis.MathJax = {
        startup: { typeset: false },
        options: { enableMenu: false },
        tex: {
          packages: ['base', 'ams', 'newcommand'],
          inlineMath: [['$', '$'], ['\\(', '\\)']],
          displayMath: [['$$', '$$'], ['\\[', '\\]']],
        },
      };
      const script = document.createElement('script');
      script.src = mathPath;
      script.addEventListener('load', () => resolve(globalThis.MathJax.startup.promise), { once: true });
      script.addEventListener('error', () => reject(new Error('本地数学公式组件未加载。')), { once: true });
      document.head.append(script);
    });
  }
  return mathLoader.then(() => globalThis.MathJax);
}

export function renderPreview(container, { kind, text, images = [] }) {
  const version = (previewVersions.get(container) ?? 0) + 1;
  previewVersions.set(container, version);
  const uploads = pendingImages(container, images);
  let fragment;
  try {
    const { fields, body } = parseDocument(text);
    fragment = document.createDocumentFragment();
    const title = valueOf(fields, 'title');
    if (title) fragment.append(createText('h1', title));
    const markdown = sanitizeMarkdown(body);
    preparePreview(markdown, uploads);
    fragment.append(markdown);
    if (isFriendPage(kind)) appendFriendGroups(fragment, valueOf(fields, 'friendGroups'), uploads);
  } catch (error) {
    fragment = createText('p', error.message, 'preview-error');
  }

  globalThis.MathJax?.typesetClear?.([container]);
  container.replaceChildren(fragment);
  if (container.querySelector('.preview-math-source')) {
    mathQueue = mathQueue.then(async () => {
      if (previewVersions.get(container) !== version) return;
      const math = await loadMathJax();
      if (previewVersions.get(container) === version) await math.typesetPromise([container]);
    }).catch(() => {
      // The TeX remains readable when MathJax cannot be loaded.
    });
  }
}
