import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const maxFiles = 512;
const maxBytes = 10 * 1024 * 1024;
const maxFileBytes = 2 * 1024 * 1024;
const encodePath = value => value.split('/').map(encodeURIComponent).join('/');
const apiBase = 'https://api.github.com/repos/';
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Cloud-Skills-Manager' };

async function githubJson(endpoint, allowMissing = false) {
  const response = await fetch(apiBase + endpoint, { headers, signal: AbortSignal.timeout(20000) });
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status + '. Check the repository URL or try again later.');
  return response.json();
}
function validPath(relative) {
  return relative.length <= 1024 && !relative.includes('\\') && !relative.includes('\0') && relative.split('/').every(part => part && part !== '.' && part !== '..' && !part.startsWith('.cloudskills-') && part !== '.git');
}
export async function inspectGithubSkill(input) {
  let url;
  try { url = new URL(input); } catch { throw new Error('Enter a valid GitHub skill URL.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port || url.username || url.password) throw new Error('Use an HTTPS github.com repository URL.');
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const [owner, repository, view, ...tail] = parts;
  const repo = repository?.replace(/\.git$/, '');
  if (!owner || !repo || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) throw new Error('Invalid GitHub repository.');
  if (view && !['tree','blob'].includes(view)) throw new Error('Use a repository folder or SKILL.md URL.');
  const endpoint = owner + '/' + repo;
  let ref, folder;
  if (!view) {
    const metadata = await githubJson(endpoint);
    ref = metadata.default_branch;
    folder = '';
  } else {
    // Try the conventional branch first, then branch names containing slashes.
    for (let count = 1; count <= tail.length; count++) {
      const candidate = tail.slice(0, count).join('/');
      const commit = await githubJson(endpoint + '/commits/' + encodeURIComponent(candidate), true);
      if (commit) {
        ref = candidate;
        folder = tail.slice(count).join('/');
        if (view === 'blob') folder = folder.replace(/(?:^|\/)SKILL\.md$/i, '');
        if (view === 'blob' && !/^skill\.md$/i.test(tail.at(-1))) throw new Error('Choose a folder or SKILL.md.');
        return inspectAtCommit(owner, repo, ref, folder, commit.sha);
      }
    }
    throw new Error('Could not resolve the GitHub branch or commit.');
  }
  const commit = await githubJson(endpoint + '/commits/' + encodeURIComponent(ref));
  return inspectAtCommit(owner, repo, ref, folder, commit.sha);
}
async function inspectAtCommit(owner, repo, ref, folder, commit) {
  const tree = await githubJson(owner + '/' + repo + '/git/trees/' + commit + '?recursive=1');
  if (tree.truncated) throw new Error('The GitHub repository listing is truncated. Choose a smaller repository.');
  const prefix = folder ? folder + '/' : '';
  const entries = tree.tree.filter(entry => entry.path.startsWith(prefix) && entry.type !== 'tree');
  const files = entries.map(entry => ({ path: entry.path.slice(prefix.length), sourcePath: entry.path, size: entry.size, sha: entry.sha, mode: entry.mode, type: entry.type }));
  const main = files.find(file => /^skill\.md$/i.test(file.path));
  if (!main) throw new Error('No SKILL.md in this folder. Open the exact skill directory on GitHub.');
  main.path = 'SKILL.md';
  if (files.some(file => file.type !== 'blob' || !['100644','100755'].includes(file.mode) || !validPath(file.path))) throw new Error('Skill contains a symbolic link, submodule or unsupported path.');
  if (new Set(files.map(file => file.path.toLowerCase())).size !== files.length) throw new Error('Skill contains duplicate file paths.');
  const totalSize = files.reduce((total, file) => total + file.size, 0);
  if (files.length > maxFiles || totalSize > maxBytes || files.some(file => file.size > maxFileBytes)) throw new Error('Skill exceeds the supported file count or size limits.');
  const slug = (folder.split('/').at(-1) || repo).toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64).replace(/-+$/,'');
  if (!slug) throw new Error('Could not determine a skill name.');
  return { owner, repo, ref, commit, folder, slug, totalSize, files: files.sort((a,b) => a.path === 'SKILL.md' ? -1 : b.path === 'SKILL.md' ? 1 : a.path.localeCompare(b.path)) };
}
export async function importGithubSkill(url, library, expectedCommit) {
  const skill = await inspectGithubSkill(url);
  if (skill.commit !== expectedCommit) throw new Error('The repository changed after preview. Preview it again.');
  const destination = path.join(library, skill.slug);
  try { await fs.lstat(destination); throw new Error('A skill with this name already exists.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await fs.mkdir(library, { recursive: true });
  const stage = await fs.mkdtemp(path.join(library, '.cloudskills-import-'));
  try {
    let index = 0;
    let failure;
    const workers = Array.from({ length: 8 }, async () => {
      while (!failure && index < skill.files.length) {
        const file = skill.files[index++];
        try {
          const downloadUrl = 'https://raw.githubusercontent.com/' + skill.owner + '/' + skill.repo + '/' + skill.commit + '/' + encodePath(file.sourcePath);
          const response = await fetch(downloadUrl, { signal: AbortSignal.timeout(30000) });
          if (!response.ok) throw new Error('Could not download ' + file.path);
          const bytes = Buffer.from(await response.arrayBuffer());
          const hash = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
          if (bytes.length !== file.size || hash !== file.sha) throw new Error('File integrity check failed: ' + file.path);
          file.sha256 = createHash('sha256').update(bytes).digest('hex');
          const output = path.join(stage, file.path);
          await fs.mkdir(path.dirname(output), { recursive: true });
          await fs.writeFile(output, bytes, { mode: 0o644, flag: 'wx' });
        } catch (error) { failure = error; }
      }
    });
    await Promise.all(workers);
    if (failure) throw failure;
    const receipt = { v: 1, slug: skill.slug, source: { kind: 'github', owner: skill.owner, repo: skill.repo, ref: skill.ref, commitSha: skill.commit, path: skill.folder, url }, installedAt: new Date().toISOString(), installer: 'cloudskills-web@0.1.0', files: skill.files.map(file => ({ path: file.path, size: file.size, sha256: file.sha256 })) };
    await fs.writeFile(path.join(stage,'.cloudskills-receipt.json'), JSON.stringify(receipt,null,2), { mode: 0o644 });
    // Reserve the name before moving files, preventing simultaneous imports from replacing it.
    await fs.mkdir(destination);
    try {
      for (const entry of await fs.readdir(stage)) await fs.rename(path.join(stage, entry), path.join(destination, entry));
    } catch (error) { await fs.rm(destination, { recursive: true, force: true }); throw error; }
    return { slug: skill.slug, files: skill.files.length, totalSize: skill.totalSize, commit: skill.commit };
  } finally { await fs.rm(stage, { recursive: true, force: true }); }
}
