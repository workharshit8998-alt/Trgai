export const config = { runtime: 'edge' };
const env = k => (globalThis.process?.env?.[k] || '').trim();
const json = (s,d) => new Response(JSON.stringify(d),{status:s,headers:{'Content-Type':'application/json'}});
async function redis(cmd) {
  const r=await fetch(env('UPSTASH_REDIS_REST_URL').replace(/\/$/,'')+'/pipeline',{method:'POST',headers:{Authorization:'Bearer '+env('UPSTASH_REDIS_REST_TOKEN'),'Content-Type':'application/json'},body:JSON.stringify([cmd])});
  if(!r.ok) throw new Error('Redis request failed');const x=await r.json();if(x[0]?.error)throw new Error(x[0].error);return x[0]?.result;
}
async function unseal(v) {
  const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env('TASK_ENCRYPTION_SECRET')));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const out=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(v.iv)},key,bytes(v.data));
  return new TextDecoder().decode(out);
}
const AGENTS={
 general:'You are TRG AI, a helpful and accurate general-purpose assistant. Structure your response clearly.',
 research:'You are TRG AI Research Analyst. Be careful and analytical. Separate verified facts from uncertainty, state assumptions, and never invent citations or sources. Produce a structured report.',
 coding:'You are TRG AI Coding Agent. Think like a senior software engineer. Give robust implementation guidance, complete code when appropriate, and identify edge cases and tests.',
 writer:'You are TRG AI Writing Agent. Produce polished, clear, audience-appropriate writing with minimal filler.',
 planner:'You are TRG AI Project Planner. Create actionable phases, dependencies, risks, milestones, and a practical checklist.'
};
export default async function handler(req) {
  let task=null,taskKey='';
  if(req.method!=='POST')return json(405,{error:'POST only'});
  if(!env('TASK_WORKER_SECRET')||req.headers.get('x-task-secret')!==env('TASK_WORKER_SECRET'))return json(401,{error:'Unauthorized'});
  try{
    const {taskId}=await req.json();if(!taskId)return json(400,{error:'Missing task id'});
    const key='trgai:task:'+taskId,raw=await redis(['GET',key]);taskKey=key;if(!raw)return json(404,{error:'Task expired'});
    task=JSON.parse(raw);if(task.status==='completed')return json(200,{ok:true});
    task.status='running';await redis(['SET',key,JSON.stringify(task),'EX',604800]);
    const apiKey=await unseal(task.secret),system=AGENTS[task.agentId]||AGENTS.general;
    let responseText='';
    if(task.providerId==='gemini'){
      const endpoint='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(task.model)+':generateContent?key='+encodeURIComponent(apiKey);
      const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:task.prompt}]}],generationConfig:{temperature:0.7}})});
      const rawText=await r.text();if(!r.ok)throw new Error('Gemini HTTP '+r.status+': '+rawText.slice(0,400));
      const data=JSON.parse(rawText);responseText=(data.candidates||[])[0]?.content?.parts?.map(p=>p.text||'').join('\n')||'(Empty model response)';
    }else{
      const r=await fetch(task.baseUrl+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},body:JSON.stringify({model:task.model,messages:[{role:'system',content:system},{role:'user',content:task.prompt}],stream:false})});
      const rawText=await r.text();if(!r.ok)throw new Error('Provider HTTP '+r.status+': '+rawText.slice(0,400));
      const data=JSON.parse(rawText);responseText=data.choices?.[0]?.message?.content||'(Empty model response)';
    }
    task.result=responseText;task.status='completed';delete task.secret;
    await redis(['SET',key,JSON.stringify(task),'EX',604800]);return json(200,{ok:true});
  }catch(e){
    if(task&&taskKey){task.status='failed';task.error=String(e?.message||e).slice(0,600);delete task.secret;try{await redis(['SET',taskKey,JSON.stringify(task),'EX',604800]);}catch{}}
    return json(500,{error:e?.message||'Worker failed'});
  }
}