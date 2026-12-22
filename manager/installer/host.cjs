const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const builtins = require('./targets.cjs');
const directory = path.join(os.homedir(), '.cloudskills');
const library = path.join(directory, 'library');
const configPath = path.join(directory, 'local-config.json');
const receiptName = '.cloudskills-receipt.json';
const slugPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const protocol = 2;
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function slug(value) { if (typeof value !== 'string' || !slugPattern.test(value)) fail('E_VALIDATION', 'Invalid skill name.'); return value; }
function load() { try { return JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; return { customTargets: [], projects: [] }; } }
function save(config) { fs.mkdirSync(directory, { recursive: true }); const temp = configPath + '.' + crypto.randomUUID(); fs.writeFileSync(temp, JSON.stringify(config, null, 2), { mode: 0o600 }); fs.renameSync(temp, configPath); }
function targets(config) {
  return [{ id: 'library', label: 'Cloud Skills Library', root: library, builtin: true, present: true },
    ...Object.entries(builtins).map(([id, t]) => ({ id, label: t.name, root: t.root, builtin: true, present: fs.existsSync(path.dirname(t.root)) })), ...config.customTargets.map(t => ({ ...t, present: fs.existsSync(t.root), builtin: false }))];
}
function inside(parent, child) { const relative = path.relative(parent, child); return relative && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative); }
function safeRoot(input) {
  if (typeof input !== 'string' || !input.trim()) fail('E_VALIDATION', 'Enter a directory path.');
  const root = path.resolve(input.replace(/^~(?=\/|$)/, os.homedir()));
  if (!inside(os.homedir(), root)) fail('E_UNSAFE_PATH', 'Choose a directory inside your home folder.');
  let probe = root;
  while (!fs.existsSync(probe)) probe = path.dirname(probe);
  const actual = fs.realpathSync(probe);
  const home = fs.realpathSync(os.homedir());
  if (actual !== home && !inside(home, actual)) fail('E_UNSAFE_PATH', 'Directory resolves outside your home folder.');
  return root;
}
function findRoot(config, id, scope = { kind: 'global' }) {
  const target = targets(config).find(t => t.id === id);
  if (!target) fail('E_TARGET_UNKNOWN', 'Unknown target.');
  if (scope.kind === 'global') return safeRoot(target.root);
  const project = config.projects.find(p => p.id === scope.projectId);
  if (scope.kind !== 'project' || !project || !builtins[id]?.project) fail('E_VALIDATION', 'Unsupported project target.');
  return safeRoot(path.join(project.root, builtins[id].project));
}
function decode(files) {
  if (!Array.isArray(files) || !files.length || files.length > 512) fail('E_VALIDATION', 'Invalid file count.');
  const seen = new Set(); let total = 0;
  const result = files.map(file => {
    const relative = file.relPath;
    if (typeof relative !== 'string' || relative.length > 1024 || relative.includes('\\') || relative.includes('\0') || relative.split('/').some(part => !part || part === '.' || part === '..') || relative === receiptName || seen.has(relative.toLowerCase())) fail('E_UNSAFE_PATH', 'Invalid file path.');
    seen.add(relative.toLowerCase());
    if (typeof file.contentB64 !== 'string') fail('E_VALIDATION', 'Missing file content.');
    const bytes = Buffer.from(file.contentB64, 'base64');
    total += bytes.length;
    if (bytes.length > 2 * 1024 * 1024 || total > 10 * 1024 * 1024 || bytes.length !== file.size || crypto.createHash('sha256').update(bytes).digest('hex') !== file.sha256) fail('E_VALIDATION', 'File size or checksum mismatch.');
    return { relative, bytes, sha256: file.sha256 };
  });
  if (!result.some(f => f.relative === 'SKILL.md')) fail('E_VALIDATION', 'Missing SKILL.md.');
  return result;
}
function install(root, p, files, replace) {
  const destination = path.join(root, slug(p.slug));
  fs.mkdirSync(root, { recursive: true });
  let existing; try { existing = fs.lstatSync(destination); } catch (e) { if(e.code !== 'ENOENT') throw e; }
  if (existing && (!replace || !existing.isDirectory() || existing.isSymbolicLink())) fail('E_EXISTS', 'Skill already exists.');
  const stage = fs.mkdtempSync(path.join(root, '.cloudskills-stage-'));
  let parked;
  try {
    for (const file of files) { const output = path.join(stage, file.relative); fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, file.bytes, { mode: 0o644, flag: 'wx' }); }
    fs.writeFileSync(path.join(stage, receiptName), JSON.stringify({ v: 1, slug: p.slug, source: p.source, installedAt: new Date().toISOString(), installer: 'cloudskills@0.1.0', files: files.map(f => ({ path: f.relative, size: f.bytes.length, sha256: f.sha256 })), scope: p.scope }, null, 2), { mode: 0o644 });
    if (existing) { parked = path.join(root, '.cloudskills-backup-' + crypto.randomUUID()); fs.renameSync(destination, parked); }
    try { fs.renameSync(stage, destination); } catch (e) { if (parked) fs.renameSync(parked, destination); throw e; }
    if (parked) fs.rmSync(parked, { recursive: true, force: true });
    return destination;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}
function scan(root, targetId, scope, projectLabel) {
  let entries; try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
  return entries.filter(e => slugPattern.test(e.name) && fs.existsSync(path.join(root,e.name,'SKILL.md'))).map(e => {
    const dir = path.join(root, e.name);
    let receipt; try { receipt = JSON.parse(fs.readFileSync(path.join(dir, receiptName), 'utf8')); } catch {}
    return { targetId, slug: e.name, path: dir, managed: !!receipt, receipt, scope, projectLabel };
  });
}
function dispatch(request) {
  const p = request.payload || {};
  const config = load();
  switch (request.action) {
    case 'ping': return { hostVersion: '0.1.0', protocolVersion: protocol, node: process.version, platform: process.platform };
    case 'list_targets': return { targets: targets(config) };
    case 'detect_apps': return { apps: targets(config).map(t => ({ ...t, kind: 'target' })) };
    case 'list_projects': return { projects: config.projects };
    case 'add_target': {
      const root = safeRoot(p.root); if (targets(config).some(t => t.root === root)) fail('E_VALIDATION', 'Directory already registered.');
      config.customTargets.push({ id: crypto.randomUUID(), label: String(p.label || path.basename(root)).slice(0,64), root }); save(config); return { targets: targets(config) };
    }
    case 'remove_target': config.customTargets = config.customTargets.filter(t => t.id !== p.targetId); save(config); return { targets: targets(config) };
    case 'add_project': {
      const root = safeRoot(p.root); if (!fs.statSync(root).isDirectory()) fail('E_VALIDATION', 'Select a project folder.');
      config.projects.push({ id: crypto.randomUUID(), label: String(p.label || path.basename(root)).slice(0,64), root }); save(config); return { projects: config.projects };
    }
    case 'remove_project': config.projects = config.projects.filter(project => project.id !== p.projectId); save(config); return { projects: config.projects };
    case 'list_installed': {
      const selected = targets(config).filter(t => !p.targetIds || p.targetIds.includes(t.id));
      const all = selected.flatMap(t => scan(t.root, t.id, { kind: 'global' }));
      for (const project of config.projects) for (const target of selected) if (builtins[target.id]?.project) all.push(...scan(path.join(project.root,builtins[target.id].project), target.id,{kind:'project',projectId:project.id},project.label));
      const page = Math.max(0, Number(p.page) || 0); return { entries: all.slice(page * 50, (page + 1) * 50), nextPage: all.length > (page + 1) * 50 ? page + 1 : undefined };
    }
    case 'install': {
      slug(p.slug); if (!Array.isArray(p.targetIds) || !p.targetIds.length || p.targetIds.length > 8) fail('E_VALIDATION','Select installation targets.');
      const files = decode(p.files); const ids = [...new Set(p.targetIds)];
      if (!ids.includes('library') && !fs.existsSync(path.join(library,p.slug))) install(safeRoot(library), { ...p, scope:{kind:'global'} }, files, false);
      return { results: ids.map(targetId => {
        try { return {targetId,ok:true,path:install(findRoot(config,targetId,p.scope),p,files,p.overwrite==='replace')}; }
        catch(e) { return {targetId,ok:false,error:{code:e.code || 'E_IO',message:e.message}}; }
      }) };
    }
    case 'uninstall': {
      const dir = path.join(findRoot(config,p.targetId,p.scope),slug(p.slug));
      if (!fs.existsSync(dir)) return { removed:false };
      if (fs.lstatSync(dir).isSymbolicLink() || !fs.existsSync(path.join(dir,receiptName))) fail('E_UNSAFE_PATH','Only managed skill folders can be removed.');
      fs.rmSync(dir,{recursive:true});return {removed:true};
    }
    default: fail('E_PROTOCOL','Unknown action.');
  }
}
let input = Buffer.alloc(0);
process.stdin.on('data', chunk => {
  input = Buffer.concat([input,chunk]);
  while(input.length >= 4) {
    const length = input.readUInt32LE(0);
    if(length > 15*1024*1024) process.exit(1);
    if(input.length < length + 4) return;
    let req, answer;
    try { req = JSON.parse(input.subarray(4,length+4)); if(req.v !== protocol && req.action !== 'ping') fail('E_PROTOCOL','Unsupported protocol.'); answer = {v:protocol,id:req.id,ok:true,result:dispatch(req)}; }
    catch(e) { answer = {v:protocol,id:req?.id || '',ok:false,error:{code:e.code || 'E_IO',message:e.message}}; }
    input = input.subarray(length+4);
    const bytes = Buffer.from(JSON.stringify(answer)); const header = Buffer.alloc(4); header.writeUInt32LE(bytes.length); process.stdout.write(Buffer.concat([header,bytes]));
  }
});
