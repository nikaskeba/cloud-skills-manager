// Public portfolio demo: synthetic data stored only in the visitor's browser.
const key = 'cloud-skills-portfolio-v1';
const sample = (slug, description, category, extras={}) => ({
  slug, description, category, files:{'SKILL.md': '---\nname: '+slug+'\ndescription: '+description+'\n---\n\n# '+slug.split('-').map(x=>x[0].toUpperCase()+x.slice(1)).join(' ')+'\n\nFollow the workflow in the supporting references.\n',...extras}
});
const initial = {
 library:[
  sample('frontend-review','Review responsive interfaces, accessibility and visual consistency.','Design',{'references/checklist.md':'# Review checklist\n- Check layout at mobile and desktop sizes.\n- Verify keyboard focus and accessible labels.\n- Report actionable findings.','templates/review.md':'# UI review\n## Findings\n## Recommended changes'}),
  sample('api-workbench','Design, document and validate REST API contracts.','Development',{'scripts/validate.py':'import json\n\ndef validate(path):\n    with open(path) as stream:\n        return json.load(stream)\n','references/contracts.md':'# API contracts\nDescribe status codes, request schema, and error responses.'}),
  sample('video-storyboard','Plan short-form video scenes, narration and production assets.','Content',{'templates/storyboard.json':'{"scenes":[{"duration":5,"visual":"Opening shot","narration":"Introduce the topic"}]}','references/workflow.md':'# Workflow\n1. Outline the story.\n2. Plan scenes.\n3. Review pacing.'}),
  sample('research-brief','Synthesize evidence into clear research briefs.','Research',{'templates/brief.md':'# Research brief\n## Question\n## Evidence\n## Findings'})
 ],
 targets:[
  {id:'universal',name:'Universal',skills:[sample('documentation-audit','Audit project documentation for gaps and outdated examples.','Development')]},
  {id:'codex',name:'Codex',skills:[sample('code-review','Review code, identify defects and suggest focused fixes.','Development')]},
  {id:'claude-code',name:'Claude Code',skills:[]},
  {id:'opencode',name:'OpenCode',skills:[]},
  {id:'cursor',name:'Cursor',skills:[sample('component-kit','Create accessible reusable UI components.','Design')]},
  {id:'gemini-cli',name:'Gemini CLI',skills:[]},
  {id:'github-copilot',name:'GitHub Copilot',skills:[]},
  {id:'cline',name:'Cline',skills:[]}
 ],
 categories:['Development','Design','Research','Automation','Content','Data','Productivity'], history:{}
};
let state;try{state=JSON.parse(localStorage.getItem(key))||structuredClone(initial);}catch{state=structuredClone(initial);}
const save=()=>localStorage.setItem(key,JSON.stringify(state));
const drafts=new Map();
const profile={id:'demo',name:'Portfolio demo',provider:'custom',model:'Simulated assistant',hasKey:false};
const nativeFetch=window.fetch.bind(window);
const getSkill=(slug,target)=>{const item=(target?state.targets.find(t=>t.id===target)?.skills:state.library)?.find(s=>s.slug===slug);if(!item)throw Error('Skill not found.');return item;};
const allSkills=()=>[...state.library,...state.targets.flatMap(t=>t.skills)];
const clone=s=>structuredClone(s);
const changes=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(f=>a[f]!==b[f]).sort().map(path=>({path,kind:a[path]===undefined?'added':b[path]===undefined?'deleted':'modified',before:a[path]||'',after:b[path]||'',binary:false}));
const githubSample=sample('api-review','Review API contracts and produce actionable documentation.','Development',{'references/review.md':'# API review\nCheck contracts, authentication, pagination and errors.','templates/report.md':'# Review report\n## Findings\n## Recommendations'});
function draftFor(id){const d=drafts.get(id);if(!d)throw Error('Draft expired. Start again.');return d;}
window.fetch=async(input,options)=>{
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  if(!url.pathname.startsWith('/api/'))return nativeFetch(input,options);
  const route=url.pathname.slice(5), p=options?.body?JSON.parse(options.body):{}, q=url.searchParams;
  let result;
  try{
    switch(route){
      case 'library': result=state;break;
      case 'skill':{
        const skill=getSkill(q.get('slug'),q.get('target')),file=q.get('file')||'SKILL.md';
        if(!Object.hasOwn(skill.files,file))throw Error('File not found.');
        result={slug:skill.slug,file,files:Object.keys(skill.files).sort().map(path=>({path,size:new TextEncoder().encode(skill.files[path]).length})),text:skill.files[file],editable:true};break;
      }
      case 'create':{
        if(state.library.some(s=>s.slug===p.slug))throw Error('A skill with this name already exists.');
        const skill=sample(p.slug,'Custom skill','Uncategorized');skill.files['SKILL.md']=p.text;state.library.push(skill);result={ok:true};break;
      }
      case 'skill/save':{const skill=getSkill(p.slug,p.target);skill.files[p.file]=p.text;if(p.file==='SKILL.md')skill.description=p.text.match(/^description:\s*(.+)$/m)?.[1]||skill.description;result={ok:true};break;}
      case 'skill/delete':{const list=p.target?state.targets.find(t=>t.id===p.target).skills:state.library;const i=list.findIndex(s=>s.slug===p.slug);if(i<0)throw Error('Skill not found.');list.splice(i,1);result={ok:true};break;}
      case 'category':{const name=p.category.trim();if(name!=='Uncategorized'&&!state.categories.includes(name))state.categories.push(name);for(const skill of allSkills())if(skill.slug===p.slug)skill.category=name;result={ok:true};break;}
      case 'categories':{const name=p.name.trim();if(!name||name==='Uncategorized'||state.categories.includes(name)&&name!==p.previous)throw Error('Choose a unique category name.');if(p.previous){state.categories=state.categories.map(c=>c===p.previous?name:c);for(const skill of allSkills())if(skill.category===p.previous)skill.category=name;}else state.categories.push(name);result={ok:true};break;}
      case 'categories/delete':{state.categories=state.categories.filter(c=>c!==p.name);for(const skill of allSkills())if(skill.category===p.name)skill.category='Uncategorized';result={ok:true};break;}
      case 'import':{if(state.library.some(s=>s.slug===p.slug))throw Error('Skill already exists.');state.library.push(clone(getSkill(p.slug,p.target)));result={ok:true};break;}
      case 'install':{const dest=state.targets.find(t=>t.id===p.target);if(dest.skills.some(s=>s.slug===p.slug))throw Error('Skill already installed.');dest.skills.push(clone(getSkill(p.slug)));result={ok:true};break;}
      case 'github/preview':{if(!p.url.startsWith('https://github.com/'))throw Error('Enter a GitHub URL.');result={slug:githubSample.slug,files:Object.entries(githubSample.files).map(([path,text])=>({path,size:text.length})),totalSize:Object.values(githubSample.files).join('').length,commit:'demo000000000000000000000000000000000000'};break;}
      case 'github/import':{if(state.library.some(s=>s.slug===githubSample.slug))throw Error('Demo sample already imported.');state.library.push(clone(githubSample));result={slug:githubSample.slug,files:Object.keys(githubSample.files).length};break;}
      case 'studio/profiles':result={profiles:[profile],providers:['custom']};break;
      case 'studio/test':result={reply:'OK (simulated model)'};break;
      case 'studio/start':{
        const existing=state.library.find(s=>s.slug===p.slug);
        if(p.create&&existing)throw Error('A skill with this name already exists.');
        const base=existing?clone(existing.files):{};const id=crypto.randomUUID();
        drafts.set(id,{id,slug:p.slug,base,files:clone(base),history:[]});result={id,files:Object.keys(base)};break;
      }
      case 'studio/chat':{
        const d=draftFor(p.id);
        if(!d.files['SKILL.md'])d.files=sample(d.slug,'A demonstration skill for '+d.slug,'Uncategorized').files;
        d.files['SKILL.md']+='\n## Requested improvement\n'+p.prompt+'\n';
        d.files['references/implementation.md']='# Implementation notes\n\n- Clarify the task and expected inputs.\n- Follow the proposed workflow.\n- Validate the final result.\n';
        d.message='Demo model proposed documentation and workflow updates. Review the files before applying.';
        d.history.push({role:'user',content:p.prompt},{role:'assistant',content:d.message});
        result={message:d.message,changes:changes(d.base,d.files),files:Object.keys(d.files)};break;
      }
      case 'studio/apply':{
        const d=draftFor(p.id);let skill=state.library.find(s=>s.slug===d.slug);const history=state.history[d.slug]||=[];
        if(skill&&!history.length)history.push({id:crypto.randomUUID(),createdAt:new Date().toISOString(),message:'Original version',files:Object.keys(skill.files).length,snapshot:clone(skill.files),conversation:[]});
        if(!skill){skill=sample(d.slug,'AI assisted skill','Uncategorized');state.library.push(skill);}
        skill.files=clone(d.files);history.push({id:crypto.randomUUID(),createdAt:new Date().toISOString(),message:d.message||'Approved demo revision',files:Object.keys(d.files).length,snapshot:clone(d.files),conversation:d.history});
        if(p.keepDraft)d.base=clone(d.files);else drafts.delete(d.id);
        result={slug:d.slug,revision:history.at(-1),...(p.keepDraft?{draftId:d.id}:{})};break;
      }
      case 'studio/discard':drafts.delete(p.id);result={ok:true};break;
      case 'studio/history':result={revisions:[...(state.history[p.slug]||[])].reverse().map(({snapshot,...r})=>r)};break;
      case 'studio/restore':{const rev=(state.history[p.slug]||[]).find(r=>r.id===p.revision);if(!rev)throw Error('Revision not found.');const id=crypto.randomUUID(),base=clone(getSkill(p.slug).files),files=clone(rev.snapshot);drafts.set(id,{id,slug:p.slug,base,files,history:[],message:'Restore demo revision'});result={id,changes:changes(base,files),files:Object.keys(files),message:'Restore selected revision'};break;}
      default:throw Error('This operation is unavailable in the portfolio demo.');
    }
    if(options?.method==='POST')save();
    return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});
  }catch(error){return new Response(JSON.stringify({error:error.message}),{status:400,headers:{'Content-Type':'application/json'}});}
};
await import('./app.js');
await import('./studio.js');
