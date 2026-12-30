(() => {
  const $ = s => document.querySelector(s);
  const ownerKey = 'trg-ai-background-owner-v1';
  let owner = localStorage.getItem(ownerKey);
  if (!owner) { owner = crypto.randomUUID().replace(/-/g, ''); localStorage.setItem(ownerKey, owner); }
  const panel = document.createElement('section');
  panel.id = 'trgBgPanel';
  panel.innerHTML = '<header><b>Background tasks</b><button id="trgBgClose">×</button></header><p class="hint">Server-side tasks keep running after you leave TRG AI.</p><textarea id="trgBgPrompt" rows="3" placeholder="What should TRG AI work on?"></textarea><button id="trgBgStart">Start background task ↗</button><div class="task-head"><b>Your tasks</b><button id="trgBgRefresh">Refresh</button></div><div id="trgBgList">No tasks yet.</div>';
  const css = document.createElement('style');
  css.textContent = '#trgBgPanel{display:none;position:fixed;z-index:99999;right:12px;top:65px;width:min(400px,calc(100vw - 24px));max-height:calc(100dvh - 80px);overflow:auto;background:#111522;color:#fff;border:1px solid #38344f;border-radius:16px;padding:14px;box-shadow:0 20px 60px #0009;font:13px system-ui}#trgBgPanel.open{display:block}#trgBgPanel header,.task-head{display:flex;justify-content:space-between;align-items:center}#trgBgPanel button{border:1px solid #46405f;border-radius:9px;padding:8px 11px;background:#27233a;color:#fff}#trgBgPanel textarea{box-sizing:border-box;width:100%;margin:12px 0 8px;padding:10px;border-radius:10px;background:#0b0f19;color:#fff;border:1px solid #39364c;font:inherit}#trgBgStart{width:100%;background:#a393ff!important;color:#100d20!important;font-weight:800}.hint{color:#aaa7b8;font-size:11px}.task-head{margin:16px 0 8px}.bg-task{padding:10px;margin:7px 0;background:#191d2b;border:1px solid #303449;border-radius:10px}.bg-task small{display:block;color:#aaa7b8;margin-top:4px}.bg-result{white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;margin-top:8px}';
  document.head.append(css); document.body.append(panel);
  const toggle = document.querySelector('#bgTasksBtn') || document.createElement('button'); if (!toggle.isConnected) { toggle.id = 'bgTasksBtn'; toggle.className = 'icon-btn'; toggle.title = 'Background tasks'; toggle.textContent = '◷'; const exportBtn = document.querySelector('#exportChat'); if (exportBtn) exportBtn.before(toggle); }
  toggle.onclick = () => { panel.classList.toggle('open'); if (panel.classList.contains('open')) load(); };
  $('#trgBgClose').onclick = () => panel.classList.remove('open');
  $('#trgBgRefresh').onclick = load;
  const esc = s => String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function api(data) {
    const r = await fetch('/api/tasks', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({owner:owner},data))});
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Task request failed'); return d;
  }
  function provider() {
    let s; try { s = JSON.parse(localStorage.getItem('trg-ai-pro-v1') || '{}'); } catch { return null; }
    const parts = String(s.activeModel || '').split(':'); const id = parts.shift(); const model = parts.join(':');
    const built = {deepseek:'https://api.deepseek.com/v1',openai:'https://api.openai.com/v1'};
    const p = s.providers && s.providers[id] || (s.customProviders || []).find(x => x.id === id);
    if (!p || p.enabled === false || id === 'anthropic' || id === 'gemini') return null;
    const k = (p.keys || []).find(x => x.value && x.status !== 'invalid' && !(x.status === 'cooldown' && x.cooldownUntil > Date.now()));
    const base = String(p.baseUrl || built[id] || '').replace(/\/+$/, '');
    if (!k || !base || !(model || p.model)) return null;
    return {baseUrl:base,model:model || p.model,apiKey:k.value};
  }
  async function load() {
    try {
      const d = await api({action:'list'}); const tasks = d.tasks || [];
      $('#trgBgList').innerHTML = tasks.length ? tasks.map(t => '<article class="bg-task"><b>'+esc(t.status.toUpperCase())+'</b><div>'+esc(t.prompt)+'</div><small>'+esc(t.model)+'</small>'+(t.error?'<div class="bg-result">'+esc(t.error)+'</div>':'')+(t.result?'<div class="bg-result">'+esc(t.result)+'</div><button data-copy="'+esc(t.id)+'">Copy</button>':'')+'</article>').join('') : 'No tasks yet.';
      $('#trgBgList').querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { const t=tasks.find(x=>x.id===b.dataset.copy); if(t) navigator.clipboard?.writeText(t.result); });
    } catch (e) { $('#trgBgList').textContent = e.message; }
  }
  $('#trgBgStart').onclick = async () => {
    const prompt = $('#trgBgPrompt').value.trim(), p = provider();
    if (!prompt) return alert('Enter a task first.');
    if (!p) return alert('Choose an active DeepSeek, OpenAI or custom OpenAI-compatible model and API key in Settings.');
    const b = $('#trgBgStart'); b.disabled = true; b.textContent = 'Queuing…';
    try { await api(Object.assign({action:'create',prompt},p)); $('#trgBgPrompt').value=''; await load(); }
    catch (e) { alert(e.message); }
    finally { b.disabled=false; b.textContent='Start background task ↗'; }
  };
  setInterval(() => { if (panel.classList.contains('open')) load(); }, 15000);
})();
