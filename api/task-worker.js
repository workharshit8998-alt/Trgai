export const config = { runtime: 'edge' };
const env = k => (globalThis.process?.env?.[k] || '').trim();
const json = (s,d) => new Response(JSON.stringify(d),{status:s,headers:{'Content-Type':'application/json'}});
async function redis(cmd) {
  const r=await fetch(env('UPSTASH_REDIS_REST_URL').replace(/\/$/,'')+'/pipeline',{method:'POST',headers:{Authorization:'Bearer '+env('UPSTASH_REDIS_REST_TOKEN'),'Content-Type':'application/json'},body:JSON.stringify([cmd])});
  if(!r.ok) throw new Error('Redis request failed'); const x=await r.json(); if(x[0]?.error) throw new Error(x[0].error); return x[0]?.result;
}
async function unseal(v) {
  const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env('TASK_ENCRYPTION_SECRET')));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const out=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(v.iv)},key,bytes(v.data));
  return new TextDecoder().decode(out);
}
export default async function handler(req) {
  if(req.method!=='POST') return json(405,{error:'POST only'});
  if(!env('TASK_WORKER_SECRET')||req.headers.get('x-task-secret')!==env('TASK_WORKER_SECRET')) return json(401,{error:'Unauthorized'});
  try {
    const {taskId}=await req.json(); if(!taskId) return json(400,{error:'Missing task id'});
    const key='trg:task:'+taskId, raw=await redis(['GET',key]); if(!raw) return json(404,{error:'Task expired'});
    const task=JSON.parse(raw); if(task.status==='completed') return json(200,{ok:true});
    task.status='running'; await redis(['SET',key,JSON.stringify(task),'EX',604800]);
    const apiKey=await unseal(task.secret);
    const r=await fetch(task.baseUrl+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},body:JSON.stringify({model:task.model,messages:[{role:'user',content:task.prompt}],stream:false})});
    const text=await r.text(); if(!r.ok) throw new Error('Provider HTTP '+r.status+': '+text.slice(0,400));
    const data=JSON.parse(text); task.result=data.choices?.[0]?.message?.content||'(Empty model response)'; task.status='completed'; delete task.secret;
    await redis(['SET',key,JSON.stringify(task),'EX',604800]); return json(200,{ok:true});
  } catch(e) {
    try { const b=await req.clone().json(), key='trg:task:'+b.taskId, raw=await redis(['GET',key]); if(raw){const t=JSON.parse(raw);t.status='failed';t.error=String(e?.message||e).slice(0,600);delete t.secret;await redis(['SET',key,JSON.stringify(t),'EX',604800]);} } catch {}
    return json(500,{error:e?.message||'Worker failed'});
  }
}
