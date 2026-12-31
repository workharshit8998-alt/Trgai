(() => {
  const $ = s => document.querySelector(s);
  const ownerKey = 'trg-ai-background-owner-v1';
  let owner = localStorage.getItem(ownerKey);
  if (!owner) { owner = crypto.randomUUID().replace(/-/g, ''); localStorage.setItem(ownerKey, owner); }
  const agents = {
    general: {label:'General assistant',prompt:'Act as a helpful, accurate general-purpose assistant. Structure the result clearly.'},
    research: {label:'Research analyst',prompt:'Act as a careful research analyst. Separate verified facts from uncertainty, explain assumptions, and provide a concise structured report. Do not invent citations or sources.'},
    coding: {label:'Coding agent',prompt:'Act as a senior software engineering agent. Inspect the request carefully, propose robust implementation steps, include complete code when useful, and mention tests and edge cases.'},
    writer: {label:'Writing agent',prompt:'Act as a skilled editor and writer. Produce polished, clear, audience-appropriate writing. Avoid filler.'},
    planner: {label:'Planning agent',prompt:'Act as a project planner. Break the objective into actionable phases, dependencies, risks, and a practical checklist.'}
  };
  const panel = document.createElement('section');
  panel.id = 'trgBgPanel';
  panel.innerHTML = '<header><b>Background AI workspace</b><button id="trgBgClose">×</button></header><p class="hint">Queued jobs run on the server, even after you close this page. Choose an agent for the task.</p><label class="bg-label" for="trgBgAgent">AI agent</label><select id="trgBgAgent"><option value="general">General assistant</option><option value="research">Research analyst</option><option value="coding">Coding agent</option><option value="writer">Writing agent</option><option value="planner">Project planner</option></select><textarea id="trgBgPrompt" rows="3" placeholder="Describe the work you want TRG AI to do…"></textarea><button id="trgBgStart">Start background task ↗</button><div class="task-head"><b>Your tasks</b><div><button id="trgBgNotify">Enable alerts</button> <button id="trgBgRefresh">Refresh</button></div></div><div id="trgBgList">No tasks yet.</div>';
  const css = document.createElement('style');
  css.textContent = '#trgBgPanel{display:none;position:fixed;z-index:99999;right:12px;top:65px;width:min(440px,calc(100vw - 24px));max-height:calc(100dvh - 80px);overflow:auto;background:#111522;color:#fff;border:1px solid #38344f;border-radius:16px;padding:14px;box-shadow:0 20px 60px #0009;font:13px system-ui}#trgBgPanel.open{display:block}#trgBgPanel header,.task-head{display:flex;justify-content:space-between;align-items:center;gap:8px}#trgBgPanel button,#trgBgPanel select{border:1px solid #46405f;border-radius:9px;padding:8px 11px;background:#27233a;color:#fff}#trgBgPanel select,#trgBgPanel textarea{box-sizing:border-box;width:100%;margin:7px 0;padding:10px;border-radius:10px;background:#0b0f19;color:#fff;border:1px solid #39364c;font:inherit}#trgBgPanel textarea{resize:vertical}#trgBgStart{width:100%;background:#a393ff!important;color:#100d20!important;font-weight:800}.hint{color:#aaa7b8;font-size:11px}.bg-label{display:block;margin-top:12px;color:#b9b4c9;font-size:11px}.task-head{margin:16px 0 8px}.bg-task{padding:10px;margin:7px 0;background:#191d2b;border:1px solid #303449;border-radius:10px}.bg-task small{display:block;color:#aaa7b8;margin-top:4px}.bg-result{white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;margin-top:8px}.bg-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.bg-actions button{font-size:11px}';
  document.head.append(css); document.body.append(panel);
  const toggle = $('#bgTasksBtn') || document.createElement('button');
  if (!toggle.isConnected) { toggle.id='bgTasksBtn';toggle.className='icon-btn';toggle.title='Background tasks';toggle.textContent='◷';const e=$('#exportChat');if(e)e.before(toggle); }
  toggle.onclick=()=>{panel.classList.toggle('open');if(panel.classList.contains('open'))load();};
  $('#trgBgClose').onclick=()=>panel.classList.remove('open');
  $('#trgBgRefresh').onclick=load;
  const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const seenKey='trg-ai-bg-notified-v1';
  let seen={};try{seen=JSON.parse(localStorage.getItem(seenKey)||'{}')||{};}catch{}
  async function api(data){
    const r=await fetch('/api/tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({owner},data))});
    const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Task request failed');return d;
  }
  function provider(){
    let s;try{s=JSON.parse(localStorage.getItem('trg-ai-pro-v1')||'{}');}catch{return null;}
    const parts=String(s.activeModel||'').split(':');const id=parts.shift();const model=parts.join(':');
    const built={deepseek:'https://api.deepseek.com/v1',openai:'https://api.openai.com/v1'};
    const p=s.providers&&s.providers[id]||(s.customProviders||[]).find(x=>x.id===id);
    if(!p||p.enabled===false||id==='anthropic')return null;
    const k=(p.keys||[]).find(x=>x.value&&x.status!=='invalid'&&!(x.status==='cooldown'&&x.cooldownUntil>Date.now()));
    const base=String(p.baseUrl||built[id]||'').replace(/\/+$/,'');
    if(!k||!model)return null;
    if(id!=='gemini'&&!base)return null;
    return {providerId:id,baseUrl:base,model,apiKey:k.value};
  }
  function saveResult(t){
    const blob=new Blob([t.result||''],{type:'text/markdown;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='trg-ai-task-'+String(t.id).slice(0,8)+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  async function load(){
    try{
      const d=await api({action:'list'}),tasks=d.tasks||[];
      $('#trgBgList').innerHTML=tasks.length?tasks.map(t=>'<article class="bg-task"><b>'+esc(t.status.toUpperCase())+'</b><div>'+esc(t.prompt)+'</div><small>'+esc(t.agentLabel||'General assistant')+' · '+esc(t.model)+'</small>'+(t.error?'<div class="bg-result">'+esc(t.error)+'</div>':'')+(t.result?'<div class="bg-result">'+esc(t.result)+'</div><div class="bg-actions"><button data-copy="'+esc(t.id)+'">Copy result</button><button data-save="'+esc(t.id)+'">Save .md file</button></div>':'')+'</article>').join(''):'No tasks yet.';
      $('#trgBgList').querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{const t=tasks.find(x=>x.id===b.dataset.copy);if(t)navigator.clipboard?.writeText(t.result);});
      $('#trgBgList').querySelectorAll('[data-save]').forEach(b=>b.onclick=()=>{const t=tasks.find(x=>x.id===b.dataset.save);if(t)saveResult(t);});
      for(const t of tasks){
        if(t.status==='completed'&&!seen[t.id]){
          seen[t.id]=true;localStorage.setItem(seenKey,JSON.stringify(seen));
          if('Notification'in window&&Notification.permission==='granted'){
            const n=new Notification('TRG AI task completed',{body:String(t.prompt||'Your task is ready').slice(0,110),icon:'./icon.svg'});
            n.onclick=()=>{window.focus();panel.classList.add('open');n.close();};
          }
        }
      }
    }catch(e){$('#trgBgList').textContent=e.message;}
  }
  $('#trgBgNotify').onclick=async()=>{
    if(!('Notification'in window))return alert('Notifications are not supported by this browser.');
    const p=await Notification.requestPermission();
    $('#trgBgNotify').textContent=p==='granted'?'Alerts enabled':'Enable alerts';
    if(p==='granted')alert('Task alerts enabled while TRG AI is open or running in the background. For alerts after the browser is fully closed, push-service setup is still required.');
  };
  $('#trgBgStart').onclick=async()=>{
    const prompt=$('#trgBgPrompt').value.trim(),p=provider(),agentId=$('#trgBgAgent').value;
    if(!prompt)return alert('Enter a task first.');
    if(!p)return alert('Choose an active DeepSeek, OpenAI, Gemini or custom OpenAI-compatible model and API key in Settings.');
    const b=$('#trgBgStart');b.disabled=true;b.textContent='Queuing…';
    try{await api(Object.assign({action:'create',prompt,agentId},p));$('#trgBgPrompt').value='';await load();}
    catch(e){alert(e.message);}
    finally{b.disabled=false;b.textContent='Start background task ↗';}
  };
  setInterval(load,20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
  load();
})();