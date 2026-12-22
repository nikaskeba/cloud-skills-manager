import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { createStudio } from './studio.mjs';
import { inspectGithubSkill, importGithubSkill } from './github.mjs';
import { fileURLToPath } from 'node:url';

const home = os.homedir();
const library = process.env.CLOUD_SKILLS_LIBRARY || path.join(home, '.cloudskills', 'library');
import targets from './installer/targets.cjs';
const categoryFile = path.join(path.dirname(library), 'categories.json');
const defaultCategories = ['Development', 'Design', 'Research', 'Automation', 'Content', 'Data', 'Productivity'];
let categoryState = { categories: defaultCategories, assignments: {} };
try { categoryState = JSON.parse(await fs.readFile(categoryFile, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
let categoryWrites = Promise.resolve();
function saveCategories() {
  const snapshot = JSON.stringify(categoryState, null, 2);
  const write = categoryWrites.catch(() => {}).then(async () => {
    const temp = categoryFile + '.tmp';
    await fs.writeFile(temp, snapshot);
    await fs.rename(temp, categoryFile);
  });
  categoryWrites = write;
  return write;
}
function categoryName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 48) throw new Error('Choose a category up to 48 characters.');
  return value.trim();
}
const publicDir = fileURLToPath(new URL('./public/', import.meta.url));
const port = Number(process.env.CLOUD_SKILLS_PORT || 4173);
const origin = 'http://127.0.0.1:' + port;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;

function validSlug(slug) {
  if (!slugPattern.test(slug || '')) throw new Error('Use a lowercase skill name with letters, numbers and hyphens.');
  return slug;
}
async function exists(file) {
  try { await fs.lstat(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
async function listSkills(root) {
  let entries;
  try { entries = await fs.readdir(root, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const skills = [];
  for (const entry of entries) {
    if (!slugPattern.test(entry.name) || !(entry.isDirectory() || entry.isSymbolicLink())) continue;
    try {
      const text = await fs.readFile(path.join(root, entry.name, 'SKILL.md'), 'utf8');
      const description = text.match(/^description:\s*(.+)$/m)?.[1]?.replace(/^['"]|['"]$/g, '') || '';
      skills.push({ slug: entry.name, description, category: Object.hasOwn(categoryState.assignments, entry.name) ? categoryState.assignments[entry.name] : "Uncategorized" });
    } catch { /* Skip entries without a readable skill file. */ }
  }
  return skills.sort((a, b) => a.slug.localeCompare(b.slug));
}
async function safeCopy(source, destination) {
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) throw new Error('Embedded symbolic links are not supported.');
  if (stat.isDirectory()) {
    await fs.mkdir(destination);
    for (const entry of await fs.readdir(source)) await safeCopy(path.join(source, entry), path.join(destination, entry));
  } else if (stat.isFile()) {
    await fs.copyFile(source, destination, 1);
    await fs.chmod(destination, 0o644);
  } else throw new Error('Unsupported file type.');
}
async function copySkill(source, destination) {
  if (await exists(destination)) throw new Error('A skill with this name already exists.');
  await fs.mkdir(path.dirname(destination), { recursive: true });
  const temp = await fs.mkdtemp(path.join(path.dirname(destination), '.cloudskills-'));
  try {
    const staged = path.join(temp, 'skill');
    await safeCopy(await fs.realpath(source), staged);
    if (!(await exists(path.join(staged, 'SKILL.md')))) throw new Error('The folder must contain SKILL.md.');
    await fs.mkdir(destination);
    try {
      for (const file of await fs.readdir(staged)) await fs.rename(path.join(staged, file), path.join(destination, file));
    } catch (error) {
      await fs.rm(destination, { recursive: true, force: true });
      throw error;
    }
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
}
function skillLocation(slug, target) {
  validSlug(slug);
  const root = target ? targets[target]?.root : library;
  if (!root) throw new Error('Unknown target.');
  return path.join(root, slug);
}
async function resolvedSkill(slug, target) {
  const folder = await fs.realpath(skillLocation(slug, target));
  if (!(await fs.stat(folder)).isDirectory() || !(await exists(path.join(folder, 'SKILL.md')))) throw new Error('Skill folder not found.');
  return folder;
}
async function listFiles(folder, relative = '') {
  const entries = await fs.readdir(path.join(folder, relative), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.cloudskills-') || entry.name === '.git' || entry.name === '.skill-installer.json') continue;
    const next = relative ? relative + '/' + entry.name : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(folder, next));
    else if (entry.isFile()) files.push({ path: next, size: (await fs.stat(path.join(folder, next))).size });
  }
  return files.sort((a, b) => a.path === 'SKILL.md' ? -1 : b.path === 'SKILL.md' ? 1 : a.path.localeCompare(b.path));
}
async function skillFile(folder, relative) {
  if (typeof relative !== 'string' || relative.includes('\\') || relative.includes('\0') || relative.split('/').some(part => !part || part === '..' || part === '.')) throw new Error('Invalid file path.');
  const file = path.join(folder, relative);
  const real = await fs.realpath(file);
  if (!real.startsWith(folder + path.sep) || real !== file || !(await fs.stat(file)).isFile()) throw new Error('File is outside the skill folder or is a symbolic link.');
  return file;
}
async function readSkillFile(file) {
  const stat = await fs.stat(file);
  if (stat.size > 1_500_000) return { text: '', editable: false, reason: 'This file is too large to edit here.' };
  const bytes = await fs.readFile(file);
  try {
    if (bytes.includes(0)) throw new Error('Binary file');
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), editable: true };
  } catch { return { text: '', editable: false, reason: 'Binary file. Text editing is unavailable.' }; }
}
async function body(req, limit = 2_000_000) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > limit) throw new Error('Request is too large.'); }
  return JSON.parse(raw || '{}');
}
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
await fs.mkdir(library, { recursive: true });
const studio = createStudio(library);
const server = http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== '127.0.0.1:' + port && req.headers.host !== 'localhost:' + port) return json(res, 403, { error: 'Local access only.' });
    const url = new URL(req.url, origin);
    if (req.method !== 'GET' && (req.headers.origin !== origin && req.headers.origin !== 'http://localhost:' + port || req.headers['x-cloud-skills'] !== 'local')) return json(res, 403, { error: 'Same-origin requests only.' });
    if (url.pathname.startsWith('/api/studio/') && ['GET','POST'].includes(req.method)) {
      return json(res, 200, await studio(url.pathname, req.method, req.method === 'POST' ? await body(req, 16_000_000) : {}));
    }
    if (req.method === 'GET' && url.pathname === '/api/library') {
      const local = await listSkills(library);
      const installed = await Promise.all(Object.entries(targets).map(async ([id, target]) => ({ id, name: target.name, skills: await listSkills(target.root) })));
      return json(res, 200, { library: local, targets: installed, categories: categoryState.categories });
    }
    if (req.method === 'GET' && url.pathname === '/api/skill') {
      const slug = url.searchParams.get('slug');
      const target = url.searchParams.get('target');
      const folder = await resolvedSkill(slug, target);
      const relative = url.searchParams.get('file') || 'SKILL.md';
      const file = await skillFile(folder, relative);
      const result = await readSkillFile(file);
      return json(res, 200, { slug, file: relative, files: await listFiles(folder), ...result });
    }
    if (req.method === 'POST' && url.pathname === '/api/github/preview') {
      const { url } = await body(req);
      return json(res, 200, await inspectGithubSkill(url));
    }
    if (req.method === 'POST' && url.pathname === '/api/github/import') {
      const { url, commit } = await body(req);
      return json(res, 201, await importGithubSkill(url, library, commit));
    }
    if (req.method === 'GET' && url.pathname === '/api/skill/image') {
      const folder = await resolvedSkill(url.searchParams.get('slug'), url.searchParams.get('target'));
      const file = await skillFile(folder, url.searchParams.get('file'));
      const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
      const type = types[path.extname(file).toLowerCase()];
      if (!type || (await fs.stat(file)).size > 2 * 1024 * 1024) return json(res, 400, { error: 'Image preview is unavailable.' });
      res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      return res.end(await fs.readFile(file));
    }
    if (req.method === 'POST' && url.pathname === '/api/skill/save') {
      const { slug, target, file, text } = await body(req);
      if (typeof text !== 'string' || Buffer.byteLength(text) > 1_500_000) throw new Error('File content is too large or invalid.');
      if (file === 'SKILL.md' && !text.trim()) throw new Error('SKILL.md cannot be empty.');
      const folder = await resolvedSkill(slug, target);
      const destination = await skillFile(folder, file);
      if (!(await readSkillFile(destination)).editable) throw new Error('This file is not editable.');
      const mode = (await fs.stat(destination)).mode & 0o777;
      const temp = path.join(path.dirname(destination), '.cloudskills-edit-' + randomUUID());
      try {
        await fs.writeFile(temp, text, { flag: 'wx', mode });
        await fs.rename(temp, destination);
      } finally { try { await fs.unlink(temp); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/skill/delete') {
      const { slug, target } = await body(req);
      const source = skillLocation(slug, target);
      const stat = await fs.lstat(source);
      if ((!stat.isDirectory() && !stat.isSymbolicLink()) || !(await exists(path.join(source,'SKILL.md')))) throw new Error('Skill folder not found.');
      const trash = path.join(path.dirname(library), 'trash');
      await fs.mkdir(trash, { recursive: true });
      const destination = path.join(trash, slug + '-' + (target || 'library') + '-' + randomUUID());
      await fs.rename(source, destination);
      return json(res, 200, { ok: true, trash: destination });
    }
    if (req.method === 'POST' && url.pathname === '/api/category') {
      const { slug, category } = await body(req);
      validSlug(slug);
      const requested = categoryName(category);
      const name = requested.toLowerCase() === 'uncategorized' ? 'Uncategorized' : categoryState.categories.find(item => item.toLowerCase() === requested.toLowerCase()) || requested;
      if (name !== 'Uncategorized' && !categoryState.categories.includes(name)) categoryState.categories.push(name);
      categoryState.assignments[slug] = name;
      await saveCategories();
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/categories') {
      const { name, previous } = await body(req);
      const category = categoryName(name);
      if (category.toLowerCase() === 'uncategorized') throw new Error('Uncategorized is a built-in group.');
      if (previous !== undefined && !categoryState.categories.includes(previous)) throw new Error('Category not found.');
      if (categoryState.categories.some(item => item !== previous && item.toLowerCase() === category.toLowerCase())) throw new Error('A category with this name already exists.');
      if (previous !== undefined) {
        categoryState.categories = categoryState.categories.map(item => item === previous ? category : item);
        for (const [slug, assigned] of Object.entries(categoryState.assignments)) {
          if (assigned === previous) categoryState.assignments[slug] = category;
        }
      } else {
        categoryState.categories.push(category);
      }
      await saveCategories();
      return json(res, 200, { ok: true, categories: categoryState.categories });
    }
    if (req.method === 'POST' && url.pathname === '/api/categories/delete') {
      const { name } = await body(req);
      if (!categoryState.categories.includes(name)) throw new Error('Category not found.');
      categoryState.categories = categoryState.categories.filter(category => category !== name);
      for (const [slug, assigned] of Object.entries(categoryState.assignments)) {
        if (assigned === name) delete categoryState.assignments[slug];
      }
      await saveCategories();
      return json(res, 200, { ok: true, categories: categoryState.categories });
    }
    if (req.method === 'POST' && url.pathname === '/api/import') {
      const { slug, target } = await body(req);
      validSlug(slug);
      if (!targets[target]) throw new Error('Unknown target.');
      await copySkill(path.join(targets[target].root, slug), path.join(library, slug));
      return json(res, 201, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/install') {
      const { slug, target } = await body(req);
      validSlug(slug);
      if (!targets[target]) throw new Error('Unknown target.');
      await copySkill(path.join(library, slug), path.join(targets[target].root, slug));
      return json(res, 201, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/create') {
      const { slug, text } = await body(req);
      validSlug(slug);
      if (typeof text !== 'string' || !text.trim()) throw new Error('SKILL.md cannot be empty.');
      const dir = path.join(library, slug);
      await fs.mkdir(dir);
      try { await fs.writeFile(path.join(dir, 'SKILL.md'), text, { flag: 'wx' }); }
      catch (error) { await fs.rmdir(dir); throw error; }
      return json(res, 201, { ok: true });
    }
    if (req.method === 'GET') {
      const downloads = { '/install.sh': 'install.sh', '/uninstall.sh': 'uninstall.sh', '/installer/host.cjs': 'host.cjs', '/installer/targets.cjs': 'targets.cjs', '/installer/checksums.txt': 'checksums.txt' };
      if (downloads[url.pathname]) {
        const filename = downloads[url.pathname];
        const contents = await fs.readFile(fileURLToPath(new URL('./installer/' + filename, import.meta.url)));
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
        return res.end(contents);
      }
      const files = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'], '/studio.js': ['studio.js', 'text/javascript'] };
      const file = files[url.pathname];
      if (file) {
        res.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff' });
        return res.end(await fs.readFile(path.join(publicDir, file[0])));
      }
    }
    return json(res, 404, { error: 'Not found.' });
  } catch (error) { return json(res, 400, { error: error.message }); }
});
server.listen(port, '127.0.0.1', () => console.log('Cloud Skills Manager running at ' + origin));
