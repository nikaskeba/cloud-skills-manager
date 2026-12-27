const $ = id => document.getElementById(id);
let data = { library: [], targets: [], categories: [] };
let view = 'library';
function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
async function api(path, payload) {
  const response = await fetch('/api/' + path, payload ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cloud-Skills': 'local' }, body: JSON.stringify(payload) } : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
function notify(message) { $('toast').textContent = message; }
async function refresh() { try { data = await api('library'); render(); } catch (e) { notify(e.message); } }
function action(text, fn, primary = false) {
  const button = element('button', text, primary ? 'primary' : 'secondary');
  button.type = 'button';
  button.onclick = async () => { button.disabled = true; try { await fn(); } catch (e) { notify(e.message); alert(e.message); } finally { button.disabled = false; } };
  return button;
}
const icons = {
  view: ['M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z','M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'],
  import: ['M12 3v12','m7 10 5 5 5-5','M4 16v4h16v-4'],
  delete: ['M4 7h16','M9 7V4h6v3','m6 7 1 14h10l1-14','M10 11v6','M14 11v6'],
  ai: ['M12 2v20','M2 12h20','m5 5 14 14','M19 5 5 19'],
  category: ['M3 4h8l10 10-7 7L3 10V4Z','M7 8h.01'],
  save: ['m5 12 4 4L19 6'],
  file: ['M6 3h8l4 4v14H6z','M14 3v5h4']
};
function iconAction(label, icon, fn, primary = false) {
  const button = action(label, fn, primary);
  button.classList.add('icon-action');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.replaceChildren();
  button.append(makeIcon(icon));
  return button;
}
function makeIcon(icon) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('width','18');svg.setAttribute('height','18');
  svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');
  svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
  svg.setAttribute('aria-hidden','true');
  for (const d of icons[icon]) { const p = document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);svg.append(p); }
  return svg;
}
for (const id of ['category', 'assign-category-value']) {
  const select = $(id);
  select.addEventListener('focus', () => { select.dataset.previous = select.value; });
  select.addEventListener('change', () => {
    if (select.value !== '') { select.dataset.previous = select.value; return; }
    const name = prompt('New category name')?.trim();
    if (!name || name.length > 48) { select.value = select.dataset.previous || 'Uncategorized'; return; }
    const existing = [...select.options].find(option => option.value.toLowerCase() === name.toLowerCase());
    if (!existing) select.add(new Option(name,name), select.options.length - 1);
    select.value = existing?.value || name;
    select.dataset.previous = select.value;
  });
}
let categorySkill;
function openCategoryAssignment(skill){
  categorySkill=skill;
  $('assign-skill-name').textContent=skill.slug;
  $('assign-category-value').value=skill.category||'Uncategorized';
  $('assign-category-message').textContent='';
  $('assign-category-dialog').showModal();
}
$('assign-category-close').onclick=()=>$('assign-category-dialog').close();
$('assign-category-form').onsubmit=async event=>{
  event.preventDefault();
  const submit=event.submitter;submit.disabled=true;
  try {
    await api('category',{slug:categorySkill.slug,category:$('assign-category-value').value});
    await refresh();$('assign-category-dialog').close();notify('Category updated.');
  } catch(error){$('assign-category-message').textContent=error.message;} finally{submit.disabled=false;}
};
function render() {
  $('heading').textContent = view === 'library' ? 'Skill library' : 'Installed skills';
  $('subtitle').textContent = view === 'library' ? 'Manage skills and install them into your AI agents.' : 'Discover skills on this device and import them into your library.';
  $('list-heading').textContent = view === 'library' ? 'Your skills' : 'Agent directories';
  $('list-subtitle').textContent = view === 'library' ? 'Shared local library' : 'Skills detected on this computer';
  const stats = $('stats');
  stats.hidden = view === 'installed';
  stats.replaceChildren();
  if (!stats.hidden) {
    for (const [icon, label, count] of [['▱', 'Library skills', data.library.length], ['◇', 'Installations', data.targets.reduce((n, t) => n + t.skills.length, 0)], ['✦', 'Agent targets', data.targets.length]]) {
      const card = element('div', '', 'stat'); card.append(element('span', icon, 'stat-icon'), element('span', label, 'stat-label'), element('strong', count)); stats.append(card);
    }
  }
  const results = view === 'library' ? data.library : data.targets.flatMap(t => t.skills.map(s => ({ ...s, target: t })));
  const list = $('skills'); list.replaceChildren();
  const query = $('search').value.toLowerCase();
  const selectedCategory = $('category-filter').value;
  const categories = [...new Set(['Uncategorized', ...data.categories])].sort();
  $('category-filter').replaceChildren(new Option('All categories', ''), ...categories.map(c => new Option(c,c)));
  $('category-filter').value = categories.includes(selectedCategory) ? selectedCategory : '';
  for (const id of ['category', 'assign-category-value']) {
    const select = $(id);
    const current = select.value;
    select.replaceChildren(...categories.map(c => new Option(c,c)), new Option('＋ New category…', ''));
    select.value = categories.includes(current) ? current : 'Uncategorized';
  }
  const activeCategory = $('category-filter').value;
  const filtered = results.filter(s => (!activeCategory || s.category === activeCategory) && (s.slug + ' ' + s.description + ' ' + (s.target?.name || '')).toLowerCase().includes(query)).sort((a,b) => a.category.localeCompare(b.category) || a.slug.localeCompare(b.slug));
  let lastCategory;
  for (const skill of filtered) {
    if (skill.category !== lastCategory) {
      lastCategory = skill.category;
      list.append(element('div', lastCategory, 'category-heading'));
    }
    const row = element('div', '', 'skill');
    const details = element('div', '', 'details');
    details.append(element('h3', skill.slug), element('p', skill.description || 'Agent skill'));
    row.append(element('span', skill.slug[0].toUpperCase(), 'tile'), details);
    if (skill.target) row.append(element('span', skill.target.name, 'badge'));
    else row.append(element('span', 'Local', 'badge'));
    const rowActions = element('div', '', 'skill-actions');
    rowActions.append(iconAction('View skill', 'view', () => showSkill(skill)));
    rowActions.append(iconAction('Change category', 'category', () => openCategoryAssignment(skill)));
    if (!skill.target) rowActions.append(iconAction('Edit with AI', 'ai', () => window.openSkillStudio(skill.slug)));
    if (skill.target && !data.library.some(s => s.slug === skill.slug)) rowActions.append(iconAction('Import skill', 'import', async () => { await api('import', { slug: skill.slug, target: skill.target.id }); await refresh(); notify('Imported ' + skill.slug); }, true));
    const remove = iconAction('Delete skill', 'delete', () => deleteSkill(skill));
    remove.classList.add('danger');
    rowActions.append(remove);
    row.append(rowActions);
    list.append(row);
  }
  if (!list.children.length) {
    const empty = element('div', '', 'empty');
    empty.append(element('h3', query ? 'No matching skills' : 'No skills here yet'), element('p', query ? 'Try a different search.' : 'Create a skill or import one from Installed skills.'));
    list.append(empty);
  }
}
async function deleteSkill(skill) {
  const location = skill.target ? skill.target.name : 'your library';
  if (!confirm('Remove "' + skill.slug + '" from ' + location + '? It will be moved to the Cloud Skills trash.')) return;
  await api('skill/delete', { slug: skill.slug, ...(skill.target ? { target: skill.target.id } : {}) });
  if ($('dialog').open) $('dialog').close();
  await refresh();
  notify('Removed ' + skill.slug + ' from ' + location + '.');
}
function deleteAction(skill) {
  const button = action('Delete', () => deleteSkill(skill));
  button.classList.add('danger');
  return button;
}
const targetPreferenceKey = 'cloud-skills-install-targets-v1';
let installTargetPreference = null;
try {
  const saved = JSON.parse(localStorage.getItem(targetPreferenceKey));
  if (Array.isArray(saved)) installTargetPreference = saved.filter(id => typeof id === 'string');
} catch { /* Detected targets are the default. */ }

function selectedInstallTargets() {
  return data.targets.filter(target => installTargetPreference === null
    ? target.skills.length > 0
    : installTargetPreference.includes(target.id));
}
function openTargetSettings(onSave) {
  const list = $('target-settings-list');
  const selected = new Set(selectedInstallTargets().map(target => target.id));
  list.replaceChildren();
  for (const target of data.targets) {
    const row = element('label', '', 'target-setting');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.name = 'targets';
    checkbox.value = target.id;
    checkbox.checked = selected.has(target.id);
    const count = target.skills.length;
    row.append(checkbox, element('span', target.name), element('small', count
      ? count + (count === 1 ? ' skill found' : ' skills found')
      : 'No skills found'));
    list.append(row);
  }
  $('target-settings-message').textContent = data.targets.length ? '' : 'No install targets are available.';
  $('target-settings-form').onsubmit = event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget).getAll('targets');
    try {
      localStorage.setItem(targetPreferenceKey, JSON.stringify(values));
    } catch {
      $('target-settings-message').textContent = 'Could not save target preferences in this browser.';
      return;
    }
    installTargetPreference = values;
    $('target-settings-dialog').close();
    onSave?.();
    notify('Install targets saved.');
  };
  $('target-settings-dialog').showModal();
}
$('target-settings').onclick = () => openTargetSettings();
$('close-target-settings').onclick = () => $('target-settings-dialog').close();

let activeFile;
let savedText = '';
let savedCategory = 'Uncategorized';
let savingPreview = false;
function isDirty() {
  return activeFile && !$('text').readOnly && $('text').value !== savedText;
}
function canDiscard() {
  if (savingPreview) return false;
  const categoryChanged = $('dialog').classList.contains('skill-preview-mode') && $('category').value !== savedCategory;
  return (!isDirty() && !categoryChanged) || confirm('Discard unsaved changes?');
}
function syncLineNumbers() {
  const editor = $('text');
  $('preview-line-numbers').hidden = editor.hidden;
  $('preview-line-numbers').textContent = editor.value.split('\n').map((_, i) => i + 1).join('\n');
  $('preview-line-numbers').scrollTop = editor.scrollTop;
}
$('text').addEventListener('input', syncLineNumbers);
$('text').addEventListener('scroll', () => { $('preview-line-numbers').scrollTop = $('text').scrollTop; });

function expandSkillEditor(expanded) {
  $('skill-workspace').classList.toggle('editor-focused', expanded);
  const button = $('preview-expand');
  const label = expanded ? 'Restore layout' : 'Expand editor';
  button.setAttribute('aria-pressed', String(expanded));
  button.setAttribute('aria-label', label);
  button.title = label;
}
$('preview-expand').onclick = () => expandSkillEditor($('preview-expand').getAttribute('aria-pressed') !== 'true');

function fileLanguage(file) {
  return ({ md:'Markdown', json:'JSON', yaml:'YAML', yml:'YAML', js:'JavaScript', ts:'TypeScript',
    py:'Python', sh:'Shell', png:'Image', jpg:'Image', jpeg:'Image', gif:'Image', webp:'Image' })[file.split('.').at(-1)?.toLowerCase()] || 'Text';
}

async function showSkill(skill) {
  const query = { slug: skill.slug, ...(skill.target ? { target: skill.target.id } : {}) };
  const result = await api('skill?' + new URLSearchParams(query));
  $('dialog').classList.add('skill-preview-mode');
  expandSkillEditor(false);
  $('dialog-title').textContent = skill.slug;
  $('preview-description').textContent = skill.description || '';
  $('preview-name').hidden = false;
  $('preview-skill-name').textContent = skill.slug;
  $('preview-about').hidden = false;
  $('preview-location').textContent = skill.target?.name || 'Local library';
  $('preview-file-count').textContent = result.files.length;
  $('preview-total-files').textContent = result.files.length;
  $('preview-ai').hidden = !!skill.target;
  $('preview-ai').onclick = async () => {
    if (!canDiscard()) return;
    $('dialog').close();
    await window.openSkillStudio(skill.slug);
  };
  const targets = $('preview-targets');
  targets.replaceChildren();
  $('preview-install').hidden = !!skill.target;
  $('name-label').hidden = true; $('slug').required = false;
  $('file-browser').hidden = false;
  $('skill-workspace').classList.add('with-files');
  const actions = $('actions'); actions.replaceChildren();
  savedCategory = skill.category || 'Uncategorized';
  $('category').value = savedCategory;
  const save = action('Save', async () => {
    const textChanged = isDirty();
    const category = $('category').value || 'Uncategorized';
    const categoryChanged = category !== savedCategory;
    if (!textChanged && !categoryChanged) {
      $('file-message').textContent = 'No changes to save.';
      return;
    }
    savingPreview = true;
    $('text').disabled = true;
    $('category').disabled = true;
    let fileSaved = false;
    try {
      if (textChanged) {
        const text = $('text').value;
        await api('skill/save', { ...query, file: activeFile, text });
        savedText = text;
        fileSaved = true;
      }
      if (categoryChanged) {
        await api('category', { slug: skill.slug, category });
        savedCategory = category;
      }
      await refresh();
      if (categoryChanged) savedCategory = $('category').value;
      $('file-message').textContent = 'Saved.';
    } catch (error) {
      $('file-message').textContent = (fileSaved ? 'File saved. Category update failed: ' : '') + error.message;
    } finally {
      $('text').disabled = false;
      $('category').disabled = false;
      savingPreview = false;
    }
  }, true);
  function displayFile(fileResult) {
    activeFile = fileResult.file;
    savedText = fileResult.text;
    $('file-label').textContent = activeFile;
    $('preview-file-language').textContent = fileLanguage(activeFile);
    $('text').value = savedText;
    $('text').readOnly = !fileResult.editable;
    const image = /\.(png|jpe?g|gif|webp)$/i.test(activeFile);
    $('file-image').hidden = !image;
    $('text').hidden = image;
    if (image) $('file-image').src = '/api/skill/image?' + new URLSearchParams({ ...query, file: activeFile });
    else $('file-image').removeAttribute('src');
    $('file-message').textContent = image ? 'Image asset' : fileResult.reason || '';
    $('text').scrollTop = 0;
    $('text').scrollLeft = 0;
    syncLineNumbers();
    for (const button of $('skill-files').querySelectorAll('.file-button')) button.classList.toggle('active', button.dataset.file === activeFile);
  }
  $('file-search').value = '';
  function renderFiles(filter = '') {
    const listing = $('skill-files');
    listing.replaceChildren();
    const folders = new Map();
    for (const entry of result.files.filter(file => file.path.toLowerCase().includes(filter.toLowerCase()))) {
      const parts = entry.path.split('/');
      let parent = listing;
      let prefix = '';
      for (const part of parts.slice(0,-1)) {
        prefix += part + '/';
        if (!folders.has(prefix)) {
          const folder = document.createElement('details');
          folder.className = 'file-folder';
          folder.open = !!filter || activeFile?.startsWith(prefix);
          folder.append(element('summary', part));
          parent.append(folder);
          folders.set(prefix, folder);
        }
        parent = folders.get(prefix);
      }
      const button = action(parts.at(-1), async () => {
        if (savingPreview || (isDirty() && !confirm('Discard unsaved file edits?'))) return;
        displayFile(await api('skill?' + new URLSearchParams({ ...query, file: entry.path })));
      });
      button.className = 'file-button';
      button.title = entry.path;
      button.dataset.file = entry.path;
      button.classList.toggle('active', entry.path === activeFile);
      button.prepend(makeIcon('file'));
      parent.append(button);
    }
  }
  $('file-search').oninput = () => renderFiles($('file-search').value);
  renderFiles();
  displayFile(result);
  actions.append(save);
  function renderInstallTargets() {
    const selected = selectedInstallTargets();
    targets.replaceChildren();
    targets.hidden = !selected.length;
    $('preview-targets-empty').hidden = !!selected.length;
    for (const target of selected) {
      const installed = target.skills.some(s => s.slug === skill.slug);
      const btn = action(target.name, async () => {
        if (!canDiscard()) return;
        await api('install', { slug: skill.slug, target: target.id });
        await refresh();
        $('dialog').close();
        notify('Installed ' + skill.slug + ' to ' + target.name);
      }, !installed && target.id === 'universal');
      btn.classList.add('preview-target');
      btn.title = installed ? target.name + ' installed' : 'Install to ' + target.name;
      btn.setAttribute('aria-label', btn.title);
      btn.disabled = installed;
      if (installed) btn.append(element('span', '✓', 'preview-installed-mark'));
      targets.append(btn);
    }
  }
  $('preview-target-settings').onclick = () => openTargetSettings(renderInstallTargets);
  if (!skill.target) renderInstallTargets();
  actions.append(deleteAction(skill));
  $('dialog').showModal();
}

const newSkillMenu = $('new-skill-menu');
newSkillMenu.addEventListener('click', event => {
  if (event.target.closest('button')) newSkillMenu.open = false;
});
document.addEventListener('click', event => {
  if (!newSkillMenu.contains(event.target)) newSkillMenu.open = false;
});
newSkillMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !newSkillMenu.open) return;
  event.preventDefault();
  newSkillMenu.open = false;
  newSkillMenu.querySelector('summary').focus();
});
$('create').onclick = () => {
  $('dialog').classList.remove('skill-preview-mode');
  expandSkillEditor(false);
  $('preview-description').textContent = '';
  $('preview-file-language').textContent = 'Markdown';
  for (const id of ['preview-name', 'preview-about', 'preview-ai', 'preview-install']) $(id).hidden = true;
  activeFile = null; savedText = ''; $('file-image').hidden = true; $('text').hidden = false; $('file-browser').hidden = true; $('skill-workspace').classList.remove('with-files'); $('file-label').textContent = 'SKILL.md'; $('file-message').textContent = '';
  $('dialog-title').textContent = 'Create skill'; $('name-label').hidden = false; $('slug').required = true; $('slug').value = '';
  $('category').value = 'Uncategorized';
  $('text').readOnly = false; $('text').value = '---\nname: my-skill\ndescription: Describe when this skill should be used.\n---\n\n# Instructions\n';
  syncLineNumbers();
  $('actions').replaceChildren(action('Create skill', async () => {
    if (!$('editor').reportValidity()) return;
    await api('create', { slug: $('slug').value, text: $('text').value }); await api('category', { slug: $('slug').value, category: $('category').value || 'Uncategorized' }); await refresh(); $('dialog').close(); notify('Skill created.');
  }, true)); $('dialog').showModal();
};
$('import-github').onclick = () => {
  $('github-url').value = '';
  $('github-preview').replaceChildren();
  $('github-message').textContent = '';
  $('github-dialog').showModal();
};
$('close-github').onclick = () => $('github-dialog').close();
$('github-form').onsubmit = async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  const url = $('github-url').value;
  button.disabled = true;
  $('github-message').textContent = 'Reading repository…';
  $('github-preview').replaceChildren();
  try {
    const skill = await api('github/preview', { url });
    const box = $('github-preview');
    box.append(element('h3', skill.slug), element('p', skill.files.length + ' files · ' + (skill.totalSize / 1024 / 1024).toFixed(2) + ' MiB · commit ' + skill.commit.slice(0,8)));
    const list = element('div', '', 'github-file-list');
    for (const file of skill.files) {
      const row = element('div', '', 'github-file');
      row.append(element('span', file.path), element('small', (file.size / 1024).toFixed(1) + ' KB'));
      list.append(row);
    }
    box.append(list, action('Import complete skill', async () => {
      $('github-message').textContent = 'Downloading and verifying ' + skill.files.length + ' files…';
      try {
        const result = await api('github/import', { url, commit: skill.commit });
        await refresh(); $('github-dialog').close(); notify('Imported ' + result.slug + ' (' + result.files + ' files).');
      } catch (error) { $('github-message').textContent = error.message; }
    }, true));
    $('github-message').textContent = 'Ready to import.';
  } catch (error) { $('github-message').textContent = error.message; }
  finally { button.disabled = false; }
};
$('editor').onsubmit = e => e.preventDefault();
$('close').onclick = () => { if (canDiscard()) $('dialog').close(); };
$('dialog').addEventListener('cancel', event => { if (!canDiscard()) event.preventDefault(); });
$('search').oninput = render;
$('category-filter').onchange = render;
document.querySelectorAll('.nav[data-view]').forEach(button => button.onclick = () => {
  view = button.dataset.view; document.querySelectorAll('.nav[data-view]').forEach(b => b.classList.toggle('active', b === button)); render();
});
function renderCategories() {
  const rows = $('category-list');
  rows.replaceChildren();
  for (const category of [...data.categories].sort((a,b) => a.localeCompare(b))) {
    const form = document.createElement('form');
    form.className = 'category-edit-row';
    const input = document.createElement('input');
    input.value = category;
    input.required = true;
    input.maxLength = 48;
    input.setAttribute('aria-label', 'Rename ' + category);
    const button = element('button', 'Save', 'secondary');
    button.type = 'submit';
    button.disabled = true;
    input.oninput = () => { button.disabled = !input.value.trim() || input.value.trim() === category; };
    const remove = iconAction('Delete category '+category, 'delete', async () => {
      if (!confirm('Delete category "'+category+'"? Its skills will move to Uncategorized.')) return;
      try {
        await api('categories/delete', { name: category });
        await refresh(); renderCategories();
        $('category-message').textContent = 'Category deleted. Skills moved to Uncategorized.';
      } catch (error) { $('category-message').textContent = error.message; }
    });
    remove.classList.add('danger');
    form.append(input, button, remove);
    form.onsubmit = async event => {
      event.preventDefault();
      button.disabled = true;
      try {
        await api('categories', { previous: category, name: input.value });
        if ($('category-filter').value === category) $('category-filter').append(new Option(input.value.trim(), input.value.trim(), true, true));
        await refresh();
        renderCategories();
        $('category-message').textContent = 'Category renamed.';
      } catch (error) {
        $('category-message').textContent = error.message;
        button.disabled = false;
      }
    };
    rows.append(form);
  }
}
$('manage-categories').onclick = () => {
  $('category-message').textContent = '';
  $('new-category').value = '';
  renderCategories();
  $('category-dialog').showModal();
};
$('close-categories').onclick = () => $('category-dialog').close();
$('new-category-form').onsubmit = async event => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('button');
  submit.disabled = true;
  try {
    await api('categories', { name: $('new-category').value });
    $('new-category').value = '';
    await refresh();
    renderCategories();
    $('category-message').textContent = 'Category added.';
  } catch (error) {
    $('category-message').textContent = error.message;
  } finally { submit.disabled = false; }
};
refresh();

// A procedural ribbon of light, animated without external image assets.
const wave = $('header-wave');
const context = wave.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let waveFrame;
function drawWave(timestamp = 0) {
  const width = wave.clientWidth;
  const height = wave.clientHeight;
  const scale = Math.min(devicePixelRatio || 1, 2);
  if (wave.width !== Math.round(width * scale) || wave.height !== Math.round(height * scale)) {
    wave.width = Math.round(width * scale);
    wave.height = Math.round(height * scale);
  }
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  const time = reducedMotion.matches ? 0 : timestamp * 0.00042;
  for (let line = 0; line < 42; line++) {
    const offset = (line - 20.5) / 21;
    const gradient = context.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, 'rgba(39,244,175,0)');
    gradient.addColorStop(.21, 'rgba(39,244,175,0.09)');
    gradient.addColorStop(.48, 'rgba(39,244,175,0.55)');
    gradient.addColorStop(.73, 'rgba(91,255,207,0.85)');
    gradient.addColorStop(1, 'rgba(39,244,175,0)');
    context.strokeStyle = gradient;
    context.lineWidth = line % 7 === 0 ? 1.15 : .52;
    context.globalAlpha = .25 + .65 * (1 - Math.abs(offset));
    context.beginPath();
    for (let x = 0; x <= width; x += 3) {
      const u = x / Math.max(width, 1);
      const envelope = Math.sin(Math.PI * u);
      const crest = Math.sin(u * Math.PI * 2.4 + time) * .21 + Math.sin(u * 10 - time * .75) * .055;
      const twist = Math.sin(u * 7.5 + time * .7) * .12;
      const y = height * (.52 + crest + offset * envelope * (.11 + twist)) - u * height * .16;
      if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.stroke();
  }
  context.globalAlpha = 1;
  if (!reducedMotion.matches) waveFrame = requestAnimationFrame(drawWave);
}
reducedMotion.addEventListener('change', () => { cancelAnimationFrame(waveFrame); drawWave(); });
window.addEventListener('resize', () => { if (reducedMotion.matches) drawWave(); });
drawWave();

window.refreshSkillsManager = refresh;
