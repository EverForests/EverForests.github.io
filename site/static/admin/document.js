const frontMatter = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m;
const fixedFields = [
  'url', 'date', 'slug', 'publishdate', 'expirydate', 'aliases',
  'legacyshell', 'legacycontent', 'legacytype', 'path', 'layout', 'type',
  'headless', 'build', '_build', 'cascade', 'outputs', 'translationkey',
];
const slugPattern = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:-[\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*$/u;

function mapping(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function namedFields(fields) {
  const result = new Map();
  for (const [key, value] of Object.entries(fields)) {
    const name = key.toLowerCase();
    if (result.has(name)) throw new Error(`YAML 中有重复字段“${key}”。`);
    result.set(name, value);
  }
  return result;
}

function field(fields, name) {
  return namedFields(fields).get(name.toLowerCase());
}

function normalSlug(value) {
  const slug = typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase() : '';
  if (!slugPattern.test(slug) || [...slug].length > 80 || slug === 'index') {
    throw new Error('文章短名请使用 1 至 80 个文字、数字或单个连字符，不能使用 index。');
  }
  return slug;
}

function shanghaiTime(date) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`;
}

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`请填写${label}。`);
  return value.trim();
}

function optionalText(value, label) {
  if (value != null && typeof value !== 'string') throw new Error(`${label}应为文字。`);
}

export function createArticle(title, slug) {
  const name = requiredText(title, '文章标题');
  const safeSlug = normalSlug(slug);
  const text = [
    '---',
    `title: ${JSON.stringify(name)}`,
    `date: ${JSON.stringify(shanghaiTime(new Date()))}`,
    `slug: ${JSON.stringify(safeSlug)}`,
    'draft: false',
    '---',
    '',
    '',
  ].join('\n');
  return { path: `content/posts/${safeSlug}.md`, text };
}

export function parseDocument(text) {
  const match = typeof text === 'string' ? frontMatter.exec(text) : null;
  if (!match || match.index !== 0) throw new Error('Markdown 开头需要一段用两行 --- 包住的 YAML 配置。');
  const yaml = globalThis.jsyaml;
  if (!yaml?.load) throw new Error('YAML 解析组件未加载，请刷新此页面。');

  let fields;
  try {
    fields = yaml.load(match[1], { schema: yaml.CORE_SCHEMA, maxDepth: 32, maxAliases: 0 });
  } catch (error) {
    const line = Number.isInteger(error.mark?.line) ? `第 ${error.mark.line + 2} 行的 ` : '';
    throw new Error(`${line}YAML 配置有误：${error.reason || error.message}`);
  }
  if (!mapping(fields)) throw new Error('Markdown 顶部的 YAML 需要使用“字段: 值”的格式。');
  namedFields(fields);
  return { fields, body: text.slice(match[0].length) };
}

export function isFriendPage(kind) {
  return kind === 'friends' || kind === 'link' || kind === 'friend';
}

export function isWebUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || /[\s\\\u0000-\u001f]/u.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

export function isFriendImage(value) {
  const localPath = typeof value === 'string' && /^\/[^/\\]/u.test(value) && !/[\s\\\u0000-\u001f]/u.test(value);
  return localPath || isWebUrl(value);
}

function checkFriendGroups(fields) {
  const groups = field(fields, 'friendGroups');
  if (!Array.isArray(groups)) throw new Error('友链配置中的 friendGroups 应是分组列表，可以填写 [] 清空。');
  for (const group of groups) {
    if (!mapping(group)) throw new Error('每个友链分组应包含 title 和 links。');
    const title = requiredText(field(group, 'title'), '友链分组标题');
    optionalText(field(group, 'description'), `“${title}”分组的说明`);
    const links = field(group, 'links');
    if (!Array.isArray(links)) throw new Error(`“${title}”分组的 links 应是列表。`);

    for (const link of links) {
      if (!mapping(link)) throw new Error(`“${title}”分组中的每项友链需要填写 name 和 url。`);
      const name = requiredText(field(link, 'name'), '友链名称');
      if (!isWebUrl(field(link, 'url'))) throw new Error(`“${name}”的网址需要以 https:// 或 http:// 开头。`);
      const image = field(link, 'image');
      if (image != null && image !== '' && !isFriendImage(image)) {
        throw new Error(`“${name}”的图片需要使用站内绝对路径或 HTTP(S) 图片网址。`);
      }
      optionalText(field(link, 'description'), `“${name}”友链的说明`);
    }
  }
}

function unchanged(value, previous) {
  if (value === previous) return true;
  if (!Array.isArray(value) || !Array.isArray(previous) || value.length !== previous.length) return false;
  return value.every((item, index) => item === previous[index]);
}

export function validateDocument({ kind, text, originalText }) {
  const doc = parseDocument(text);
  const values = namedFields(doc.fields);
  requiredText(values.get('title'), '标题');

  if (values.has('draft') && values.get('draft') !== false) {
    throw new Error('发布前请把 draft 设为 false，或者移除这行。');
  }
  if (typeof originalText === 'string' && originalText !== '') {
    const previous = namedFields(parseDocument(originalText).fields);
    for (const name of fixedFields) {
      if (values.has(name) !== previous.has(name) || !unchanged(values.get(name), previous.get(name))) {
        throw new Error(`发布时请保留原有的 ${name} 字段，以维持既有链接和页面样式。`);
      }
    }
  }

  if (kind === 'article' || kind === 'post') {
    const date = values.get('date');
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(date) || !Number.isFinite(Date.parse(date))) {
      throw new Error('date 应填写有效日期，例如 2026-12-05T09:00:00+08:00。');
    }
    if (!originalText) {
      const slug = values.get('slug');
      if (normalSlug(slug) !== slug) throw new Error('slug 请使用规范的小写短名。');
      if (fixedFields.some((name) => name !== 'date' && name !== 'slug' && values.has(name))) {
        throw new Error('在线新建文章的网址由日期和短名生成，请保留新建时生成的路由配置。');
      }
    }
  }
  if (isFriendPage(kind)) checkFriendGroups(doc.fields);
  return doc;
}
