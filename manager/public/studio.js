const $ = id => document.getElementById(id);
const request = async (route, payload) => {
  const response = await fetch('/api/studio/'+route,payload===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Cloud-Skills':'local'},body:JSON.stringify(payload)});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error);
  return result;
};
function node(tag,text='',className=''){const element=document.createElement(tag);element.textContent=text;if(className)element.className=className;return element;}
function button(text,fn,primary=false){const b=node('button',text,primary?'primary':'secondary');b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){message(e.message);}finally{b.disabled=false;}};return b;}
function message(text){$('studio-message').textContent=text;}
let profiles=[], editing=null, draft=null, slug=null, busy=false, pending=false;
const providerNames={openai:'OpenAI',anthropic:'Anthropic',gemini:'Gemini',openrouter:'OpenRouter',custom:'Custom'};
async function loadProfiles(){profiles=(await request('profiles')).profiles; const selected=$('studio-model').value;$('studio-model').replaceChildren(...profiles.map(p=>new Option(p.name+' · '+p.model,p.id)));if(profiles.some(p=>p.id===selected))$('studio-model').value=selected;renderProfiles();}
function resetProfile(){editing=null;$('model-form').reset();$('model-form-title').textContent='Add model';$('model-key').placeholder='Enter API key';$('model-url-label').hidden=true;}
function renderProfiles(){
  const list=$('model-list');list.replaceChildren();
  for(const profile of profiles){
    const row=node('div','','model-row');const detail=node('div');detail.append(node('strong',profile.name),node('p',providerNames[profile.provider]+' · '+profile.model));row.append(detail,button('Edit',()=>{editing=profile.id;$('model-form-title').textContent='Edit model';$('model-name').value=profile.name;$('model-provider').value=profile.provider;$('model-url').value=profile.baseUrl;$('model-url-label').hidden=profile.provider!=='custom';$('model-id').value=profile.model;$('model-key').value='';$('model-key').placeholder='Leave blank to keep existing key';}),button('Test',async()=>{try{$('model-message').textContent='Testing connection…';const r=await request('test',{profileId:profile.id});$('model-message').textContent='Connected: '+r.reply;}catch(e){$('model-message').textContent=e.message;}}));list.append(row);
  }
}
async function openModelSettings(){
  try{await loadProfiles();resetProfile();$('model-message').textContent='';$('model-dialog').showModal();}
  catch(e){if($('studio-dialog').open)message(e.message);else alert(e.message);}
}
$('studio-settings').onclick=openModelSettings;
$('studio-configure').onclick=openModelSettings;
$('model-close').onclick=()=>$('model-dialog').close();
$('model-reset').onclick=resetProfile;
$('model-provider').onchange=()=>{$('model-url-label').hidden=$('model-provider').value!=='custom';};
$('model-form').onsubmit=async event=>{event.preventDefault();const submit=event.submitter;submit.disabled=true;try{await request('profiles',{id:editing,name:$('model-name').value,provider:$('model-provider').value,model:$('model-id').value,baseUrl:$('model-url').value,key:$('model-key').value});resetProfile();await loadProfiles();$('model-message').textContent='Model saved.';}catch(e){$('model-message').textContent=e.message;}finally{submit.disabled=false;}};
let artifactPaths=[], artifactChanges=new Map(), selectedArtifact='', previewRequest=0;

async function previewArtifact(path,version){
  const sequence=++previewRequest;
  const output=$('studio-artifact-content');
  $('studio-artifact-preview').hidden=!path;
  if(!path)return;
  const change=artifactChanges.get(path);
  const compare=change?.kind==='modified'&&!change.binary;
  const showBefore=compare&&version==='before';
  $('studio-artifact-path').textContent=path;
  $('studio-artifact-versions').hidden=!compare;
  $('studio-before').setAttribute('aria-pressed',String(showBefore));
  $('studio-after').setAttribute('aria-pressed',String(!showBefore));
  if(change){
    output.textContent=change.binary?'Binary file. Review its status in the file list.'
      :(showBefore||change.kind==='deleted'?change.before:change.after);
    return;
  }
  output.textContent='Loading file…';
  try{
    const response=await fetch('/api/skill?'+new URLSearchParams({slug,file:path}));
    const file=await response.json();
    if(!response.ok)throw new Error(file.error);
    if(sequence===previewRequest)output.textContent=file.editable?file.text:file.reason||'This file has no text preview.';
  }catch(error){
    if(sequence===previewRequest)output.textContent=error.message;
  }
}
function selectArtifact(path){
  selectedArtifact=path;
  for(const item of $('studio-files').querySelectorAll('[data-artifact]')){
    if(item.dataset.artifact===path)item.setAttribute('aria-current','true');
    else item.removeAttribute('aria-current');
  }
  previewArtifact(path);
}
$('studio-before').onclick=()=>previewArtifact(selectedArtifact,'before');
$('studio-after').onclick=()=>previewArtifact(selectedArtifact,'after');

function renderArtifacts(files,changes){
  artifactPaths=files;
  artifactChanges=new Map(changes.map(change=>[change.path,change]));
  pending=changes.length>0;
  $('studio-apply').disabled=!pending||busy;
  $('studio-review-actions').hidden=!pending;
  $('studio-review-title').textContent=pending?changes.length+' proposed '+(changes.length===1?'change':'changes'):'';
  const paths=[...new Set([...files,...artifactChanges.keys()])].filter(file=>!file.startsWith('.cloudskills-')&&file!=='.skill-installer.json');
  const list=$('studio-files');
  list.replaceChildren();
  list.hidden=!paths.length;
  $('studio-artifacts-empty').hidden=!!paths.length;
  for(const path of paths){
    const item=node('button','','studio-file');
    item.type='button';
    item.dataset.artifact=path;
    item.append(node('span',path));
    const status=artifactChanges.get(path)?.kind;
    if(status)item.append(node('span',status,'artifact-status '+status));
    item.onclick=()=>selectArtifact(path);
    list.append(item);
  }
  const current=paths.includes(selectedArtifact)?selectedArtifact:'';
  const firstChange=changes.find(change=>paths.includes(change.path))?.path;
  selectArtifact((artifactChanges.has(current)?current:firstChange)||current||(paths.includes('SKILL.md')?'SKILL.md':paths[0])||'');
}
function chat(role,text){
  const entry=node('div','','studio-chat-entry '+role);
  entry.append(node('strong',role==='user'?'You':'Assistant'),node('p',text));
  const conversation=$('studio-conversation');
  conversation.append(entry);
  conversation.scrollTop=conversation.scrollHeight;
}
function formatSkillName(value){
  return value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64).replace(/-+$/,'');
}
function updateNamePreview(){
  const formatted=formatSkillName($('studio-slug').value);
  $('studio-slug-preview').textContent=formatted ? 'Saved as '+formatted : '';
  return formatted;
}
function updateAttachments(){
  const count=$('studio-attachments').files.length;
  $('studio-attachment-count').textContent=count ? count+' '+(count===1?'file':'files')+' attached' : '';
}
async function start(name,create){
  const r=await request('start',{slug:name,create});
  draft=r.id;slug=name;
  $('studio-start').hidden=true;
  $('studio-history').hidden=create;
  $('studio-subtitle').textContent=name;
  $('studio-prompt').placeholder='Ask for a change or add more detail…';
  renderArtifacts(r.files,[]);
}
window.openSkillStudio=async name=>{
  if($('studio-dialog').open)return;
  draft=null;slug=null;pending=false;
  $('studio-chat-form').reset();updateAttachments();updateNamePreview();
  $('studio-start').hidden=!!name;$('studio-history').hidden=true;
  $('studio-subtitle').textContent=name||'Create a skill through conversation.';
  $('studio-prompt').placeholder=name?'Ask for a change or add more detail…':'Describe the skill you want to build…';
  selectedArtifact='';$('studio-conversation').replaceChildren();renderArtifacts([],[]);
  message('');
  $('studio-dialog').showModal();
  busy=true;$('studio-send').disabled=true;
  try{
    await loadProfiles();
    if(name)await start(name,false);
    chat('assistant',name?'What would you like to improve in this skill?':'What should your skill help you do? Tell me the task, the workflow, or the result you want.');
    if(!profiles.length)message('Choose a model in Model settings to start chatting.');
    (name?$('studio-prompt'):$('studio-slug')).focus();
  }catch(e){message(e.message);}
  finally{busy=false;$('studio-send').disabled=false;}
};
$('studio-new').onclick=()=>window.openSkillStudio();
$('studio-slug').oninput=updateNamePreview;
$('studio-attachments').onchange=updateAttachments;
async function discard(){if(draft)await request('discard',{id:draft});draft=null;pending=false;$('studio-dialog').close();}
$('studio-close').onclick=async()=>{if(busy)return;if(pending&&!confirm('Close and discard unapproved changes?'))return;try{await discard();}catch(e){message(e.message);}};
$('studio-dialog').addEventListener('cancel',event=>{event.preventDefault();$('studio-close').click();});
$('studio-discard').onclick=async()=>{if(busy)return;if(!pending||confirm('Discard the unapproved draft and close Studio?'))try{await discard();}catch(e){message(e.message);}};
function readAttachment(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,type:file.type||'application/octet-stream',data:String(reader.result).split(',')[1]});reader.onerror=()=>reject(new Error('Could not read '+file.name));reader.readAsDataURL(file);});}
$('studio-prompt').onkeydown=event=>{
  if(event.key!=='Enter'||event.shiftKey||event.isComposing)return;
  event.preventDefault();
  if(!busy)$('studio-chat-form').requestSubmit($('studio-send'));
};
$('studio-chat-form').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const profileId=$('studio-model').value;
  if(!profileId){message('Configure a model in Model settings first.');return;}
  const submit=$('studio-send'),prompt=$('studio-prompt').value.trim();if(!prompt)return;
  const name=draft?slug:updateNamePreview();
  if(!name){message('Enter a skill name with at least one letter or number.');$('studio-slug').focus();return;}
  busy=true;submit.disabled=true;$('studio-apply').disabled=true;
  const attachmentsInput=$('studio-attachments');
  try{
    const attachments=await Promise.all([...attachmentsInput.files].map(readAttachment));
    if(!draft)await start(name,true);
    chat('user',prompt+(attachments.length?'\nAttachments: '+attachments.map(a=>a.name).join(', '):''));
    $('studio-prompt').value='';message('Assistant is working…');
    const r=await request('chat',{id:draft,profileId,prompt,attachments});
    chat('assistant',r.message);renderArtifacts(r.files,r.changes);
    attachmentsInput.value='';updateAttachments();
    message(r.changes.length?'Keep chatting to refine the draft, or review and approve it.':'');
  }catch(e){
    if(!$('studio-prompt').value)$('studio-prompt').value=prompt;
    message(e.message);
  }finally{busy=false;submit.disabled=false;$('studio-apply').disabled=!pending;$('studio-prompt').focus();}
};
$('studio-apply').onclick=async()=>{
  if(busy||!pending)return;
  busy=true;$('studio-apply').disabled=true;$('studio-send').disabled=true;
  try{
    const r=await request('apply',{id:draft,keepDraft:true});
    if(r.draftId)draft=r.draftId;
    else { const reopened=await request('start',{slug:r.slug,create:false});draft=reopened.id; }
    renderArtifacts(artifactPaths,[]);
    $('studio-history').hidden=false;
    message('Revision saved. Keep chatting, or choose Done.');
    await window.refreshSkillsManager?.();
  }catch(e){message(e.message);}
  finally{busy=false;$('studio-apply').disabled=!pending;$('studio-send').disabled=false;}
};
$('studio-history').onclick=async()=>{
  if(busy)return;
  try{
    const result=await request('history',{slug}),list=$('history-list');list.replaceChildren();
    if(!result.revisions.length)list.append(node('p','No approved revisions yet.'));
    for(const revision of result.revisions){
      const row=node('div','','model-row');const info=node('div');info.append(node('strong',revision.message),node('p',new Date(revision.createdAt).toLocaleString()+' · '+revision.files+' files'));
      if(revision.conversation?.length){const details=document.createElement('details');details.append(node('summary','Conversation'),...revision.conversation.map(m=>node('p',m.role+': '+m.content)));info.append(details);}
      row.append(info,button('Compare / restore',async()=>{if(pending&&!confirm('Replace the current unapproved draft?'))return;const r=await request('restore',{slug,revision:revision.id});if(draft)await request('discard',{id:draft});draft=r.id;renderArtifacts(r.files,r.changes);chat('assistant',r.message);$('history-dialog').close();message('Review and approve the restoration.');}));list.append(row);
    }
    $('history-message').textContent='';$('history-dialog').showModal();
  }catch(e){message(e.message);}
};
$('history-close').onclick=()=>$('history-dialog').close();
