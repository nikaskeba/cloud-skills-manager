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
$('studio-settings').onclick=async()=>{try{await loadProfiles();resetProfile();$('model-message').textContent='';$('model-dialog').showModal();}catch(e){alert(e.message);}};
$('model-close').onclick=()=>$('model-dialog').close();
$('model-reset').onclick=resetProfile;
$('model-provider').onchange=()=>{$('model-url-label').hidden=$('model-provider').value!=='custom';};
$('model-form').onsubmit=async event=>{event.preventDefault();const submit=event.submitter;submit.disabled=true;try{await request('profiles',{id:editing,name:$('model-name').value,provider:$('model-provider').value,model:$('model-id').value,baseUrl:$('model-url').value,key:$('model-key').value});resetProfile();await loadProfiles();$('model-message').textContent='Model saved.';}catch(e){$('model-message').textContent=e.message;}finally{submit.disabled=false;}};
function files(list){
  const tree=$('studio-files');tree.replaceChildren();const folders=new Map();
  for(const file of list){
    const parts=file.split('/');let parent=tree,prefix='';
    for(const part of parts.slice(0,-1)){
      prefix+=part+'/';
      if(!folders.has(prefix)){const folder=document.createElement('details');folder.className='file-folder';folder.append(node('summary',part));parent.append(folder);folders.set(prefix,folder);}
      parent=folders.get(prefix);
    }
    const label=node('div',parts.at(-1),'studio-file');label.title=file;parent.append(label);
  }
}
function chat(role,text){const entry=node('div','','studio-chat-entry '+role);entry.append(node('strong',role==='user'?'You':'Assistant'),node('p',text));$('studio-conversation').append(entry);entry.scrollIntoView({block:'nearest'});}
function review(changes){
  pending=changes.length>0;$('studio-apply').disabled=!pending;
  const list=$('studio-changes');list.replaceChildren();
  if(!changes.length){list.append(node('p','No proposed file changes.'));return;}
  for(const change of changes){
    const row=document.createElement('details');row.className='studio-change '+change.kind;
    row.append(node('summary',change.kind.toUpperCase()+' · '+change.path));
    if(change.binary)row.append(node('p','Binary file change'));
    else{
      const diff=node('div','','studio-diff');
      for(const [label,value] of [['Before',change.before],['After',change.after]]){const column=node('div');column.append(node('small',label),node('pre',value??''));diff.append(column);}
      row.append(diff);
    }
    list.append(row);
  }
}
async function start(name,create){
  const r=await request('start',{slug:name,create});draft=r.id;slug=name;pending=false;$('studio-start').hidden=true;$('studio-workspace').hidden=false;$('studio-subtitle').textContent=name;$('studio-conversation').replaceChildren();files(r.files);review([]);message(profiles.length?'':'Add a model in Model settings before sending a request.');
}
window.openSkillStudio=async name=>{try{await loadProfiles();draft=null;slug=null;pending=false;message('');$('studio-start').hidden=!!name;$('studio-workspace').hidden=true;$('studio-slug').value=name||'';$('studio-subtitle').textContent='Create or improve a complete skill.';$('studio-dialog').showModal();if(name)await start(name,false);}catch(e){message(e.message);}};
$('studio-new').onclick=()=>window.openSkillStudio();
$('studio-begin').onclick=async()=>{try{await start($('studio-slug').value.trim(),true);}catch(e){message(e.message);}};
async function discard(){if(draft)await request('discard',{id:draft});draft=null;pending=false;$('studio-dialog').close();}
$('studio-close').onclick=async()=>{if(busy)return;if(pending&&!confirm('Discard unapproved changes?'))return;try{await discard();}catch(e){message(e.message);}};
$('studio-dialog').addEventListener('cancel',event=>{event.preventDefault();$('studio-close').click();});
$('studio-discard').onclick=async()=>{if(busy)return;if(!pending||confirm('Discard this draft?'))try{await discard();}catch(e){message(e.message);}};
function readAttachment(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,type:file.type||'application/octet-stream',data:String(reader.result).split(',')[1]});reader.onerror=reject;reader.readAsDataURL(file);});}
$('studio-chat-form').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  if(!$('studio-model').value){message('Configure a model in Model settings first.');return;}
  const submit=event.submitter,prompt=$('studio-prompt').value.trim();if(!prompt)return;
  busy=true;submit.disabled=true;message('The model is working…');
  try{
    const attachments=await Promise.all([...$('studio-attachments').files].map(readAttachment));
    chat('user',prompt+(attachments.length?'\nAttachments: '+attachments.map(a=>a.name).join(', '):''));
    const r=await request('chat',{id:draft,profileId:$('studio-model').value,prompt,attachments});
    chat('assistant',r.message);files(r.files);review(r.changes);$('studio-prompt').value='';$('studio-attachments').value='';message(r.changes.length?'Review the proposed changes before applying.':'');
  }catch(e){message(e.message);}finally{busy=false;submit.disabled=false;}
};
$('studio-apply').onclick=async()=>{if(busy||!pending)return;busy=true;$('studio-apply').disabled=true;try{const r=await request('apply',{id:draft});draft=null;pending=false;await window.refreshSkillsManager?.();await start(r.slug,false);message('Revision saved. You can continue editing.');}catch(e){message(e.message);$('studio-apply').disabled=!pending;}finally{busy=false;}};
$('studio-history').onclick=async()=>{
  if(busy)return;
  try{
    const result=await request('history',{slug}),list=$('history-list');list.replaceChildren();
    if(!result.revisions.length)list.append(node('p','No approved revisions yet.'));
    for(const revision of result.revisions){
      const row=node('div','','model-row');const info=node('div');info.append(node('strong',revision.message),node('p',new Date(revision.createdAt).toLocaleString()+' · '+revision.files+' files'));
      if(revision.conversation?.length){const details=document.createElement('details');details.append(node('summary','Conversation'),...revision.conversation.map(m=>node('p',m.role+': '+m.content)));info.append(details);}
      row.append(info,button('Compare / restore',async()=>{if(pending&&!confirm('Replace the current unapproved draft?'))return;const r=await request('restore',{slug,revision:revision.id});if(draft)await request('discard',{id:draft});draft=r.id;files(r.files);review(r.changes);chat('assistant',r.message);$('history-dialog').close();message('Review and approve the restoration.');}));list.append(row);
    }
    $('history-message').textContent='';$('history-dialog').showModal();
  }catch(e){message(e.message);}
};
$('history-close').onclick=()=>$('history-dialog').close();
