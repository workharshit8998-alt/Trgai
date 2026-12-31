export const config = { runtime: 'edge' };
const H = {'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
const reply = (s,d) => new Response(JSON.stringify(d),{status:s,headers:H});
const env = k => (globalThis.process?.env?.[k] || '').trim();
async function redis(cmd) {
  const r = await fetch(env('UPSTASH_REDIS_REST_URL').replace(/\/$/,'')+'/pipeline',{method:'POST',headers:{Authorization:'Bearer '+env('UPSTASH_REDIS_REST_TOKEN'),'Content-Type':'application/json'},body:JSON.stringify([cmd])});
  if(!r.ok) throw new Error('Redis request failed'); const x=await r.json(); if(x[0]?.error) throw new Error(x[0].error); return x[0]?.result;
}
async function seal(value) {
  const secret=env('TASK_ENCRYPTION_SECRET'); if(!secret) throw new Error('Set TASK_ENCRYPTION_SECRET in Vercel.');
  const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value));
  const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a)));
  return {iv:b64(iv),data:b64(data)};
}
export default async function handler(req) {
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers:H});
  if(req.method!=='POST') return reply(405,{error:'POST only'});
  try {
    const b=await req.json(), owner=String(b.owner||'');
    if(!/^[a-zA-Z0-9_-]{20,80}$/.test(owner)) return reply(400,{error:'Invalid workspace id'});
    if(b.action==='create') {
      const prompt=String(b.prompt||'').trim(),providerId=String(b.providerId||''),baseUrl=String(b.baseUrl||'').replace(/\/+$/,''),model=String(b.model||''),apiKey=String(b.apiKey||''),agentId=String(b.agentId||'general');
      if(!prompt||prompt.length>30000||!['deepseek','openai','custom','gemini'].includes(providerId)||!model||!apiKey||(providerId==='gemini'?false:!/^https:\/\//i.test(baseUrl))) return reply(400,{error:'Prompt, supported provider, model and API key are required.'});
      if(!['general','research','coding','writer','planner'].includes(agentId)) return reply(400,{error:'Unknown AI agent.'});
      const token=env('QSTASH_TOKEN'),worker=env('TASK_WORKER_SECRET'),app=env('APP_URL');
      if(!token||!worker||!app||!env('UPSTASH_REDIS_REST_URL')||!env('UPSTASH_REDIS_REST_TOKEN')) return reply(503,{error:'Configure Upstash Redis, QSTASH_TOKEN, TASK_WORKER_SECRET and APP_URL in Vercel first.'});
      const id=crypto.randomUUID(),task={id,owner,prompt,providerId,baseUrl,model,agentId,secret:await seal(apiKey),status:'queued',createdAt:Date.now()};
      await redis(['SET','trgai:task:'+id,JSON.stringify(task),'EX',604800]);
      await redis(['SADD','trgai:owner:'+owner,id]);await redis(['EXPIRE','trgai:owner:'+owner,604800]);
      const url=app.replace(/\/$/,'')+'/api/task-worker';
      const q=await fetch('https://qstash-eu-central-1.upstash.io/v2/publish/'+encodeURIComponent(url),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Upstash-Forward-x-task-secret':worker},body:JSON.stringify({taskId:id})});
      if(!q.ok)return reply(502,{error:'Queue service rejected the task: '+(await q.text()).slice(0,200)});
      return reply(202,{ok:true,id});
    }
    if(b.action==='list') {
      const ids=await redis(['SMEMBERS','trgai:owner:'+owner])||[],tasks=[];
      for(const id of ids.slice(-40)){const raw=await redis(['GET','trgai:task:'+id]);if(raw){const t=JSON.parse(raw);tasks.push({id:t.id,status:t.status,prompt:t.prompt,model:t.model,agentId:t.agentId,agentLabel:({general:'General assistant',research:'Research analyst',coding:'Coding agent',writer:'Writing agent',planner:'Project planner'})[t.agentId]||'General assistant',result:t.result||'',error:t.error||'',createdAt:t.createdAt});}}
      tasks.sort((a,b)=>b.createdAt-a.createdAt);return reply(200,{tasks});
    }
    return reply(400,{error:'Unknown action'});
  }catch(e){return reply(500,{error:e?.message||'Task API failed'});}
}