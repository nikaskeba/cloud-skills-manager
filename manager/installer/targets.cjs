const os = require('node:os');
const path = require('node:path');
const home = os.homedir();
const config = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
const codex = process.env.CODEX_HOME || path.join(home, '.codex');
module.exports = {
  universal: { name: 'Universal', root: path.join(home, '.agents', 'skills'), project: '.agents/skills' },
  'claude-code': { name: 'Claude Code', root: path.join(home, '.claude', 'skills'), project: '.claude/skills' },
  codex: { name: 'Codex', root: path.join(codex, 'skills'), project: '.agents/skills' },
  opencode: { name: 'OpenCode', root: path.join(config, 'opencode', 'skills'), project: '.opencode/skills' },
  cursor: { name: 'Cursor', root: path.join(home, '.cursor', 'skills'), project: '.cursor/skills' },
  'gemini-cli': { name: 'Gemini CLI', root: path.join(home, '.gemini', 'skills'), project: '.gemini/skills' },
  'github-copilot': { name: 'GitHub Copilot', root: path.join(home, '.copilot', 'skills'), project: '.github/skills' },
  cline: { name: 'Cline', root: path.join(home, '.cline', 'skills'), project: '.cline/skills' },
  windsurf: { name: 'Windsurf', root: path.join(home, '.codeium', 'windsurf', 'skills'), project: '.windsurf/skills' },
  'roo-code': { name: 'Roo Code', root: path.join(home, '.roo', 'skills'), project: '.roo/skills' },
};
