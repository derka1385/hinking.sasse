/* Focused integration checks: no real Google account, email, or applicant data. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const roles = JSON.parse(fs.readFileSync(path.join(root, 'site/data/committee-roles.json'), 'utf8')).roles;
const template = fs.readFileSync(path.join(root, 'site/integrations/google-apps-script/Code.gs.template'), 'utf8');
const transport = fs.readFileSync(path.join(root, 'site/assets/js/committee-delivery.js'), 'utf8');
const configuration = { type: 'google-apps-script', url: 'https://script.google.com/macros/s/TEST_DEPLOYMENT/exec' };
const application = () => ({firstName:'Test',lastName:'Applicant',email:'applicant@example.com',programme:'MSc',hasExperience:'no',experience:'',interests:['Hiking'],roles:['alpine-coordinator','entertainment-coordinator','trail-running-coordinator'],contactConsent:true,website:'',requestKey:randomUUID(),nonce:randomUUID(),returnOrigin:'https://derka1385.github.io'});

function relay() {
  const properties = new Map(), cache = new Map(), emails = [];
  const state = { quota: 100, failMail: false, released: 0 };
  const props = {getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v),getProperties:()=>Object.fromEntries(properties),deleteProperty:k=>properties.delete(k)};
  const html = value => ({html:value,setXFrameOptionsMode(){return this;}});
  const context = vm.createContext({
    PropertiesService:{getScriptProperties:()=>props},
    MailApp:{getRemainingDailyQuota:()=>state.quota,sendEmail:message=>{if(state.failMail)throw new Error('Simulated provider error: private details');emails.push(message);}},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>state.released++})},
    CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest()),getUuid:randomUUID},
    HtmlService:{createHtmlOutput:html,XFrameOptionsMode:{ALLOWALL:'all'}},
    ContentService:{createTextOutput:s=>({text:s,setMimeType(){return this;}}),MimeType:{JSON:'json'}}
  });
  vm.runInContext(template.replace("'__COMMITTEE_EMAIL__'", "'board@example.com'").replace('__ROLE_MAP__', JSON.stringify(Object.fromEntries(roles.map(r=>[r.id,r.name])))), context);
  context.configure();
  function post(payload) {
    const output = context.doPost({parameter:{payload:JSON.stringify(payload)}});
    let response;
    const script = output.html.match(/<script>([\s\S]*)<\/script>/)?.[1];
    if(script)vm.runInNewContext(script,{window:{top:{postMessage:(data,origin)=>{response={data:JSON.parse(JSON.stringify(data)),origin};}}}});
    return response;
  }
  return {context,properties,emails,state,post};
}

function browser() {
  const listeners = new Set(), nodes = [], requests = [];
  const state = {fetchResponse:null};
  function element(tag) {
    const node={tag,children:[],append(...items){this.children.push(...items);},remove(){const i=nodes.indexOf(this);if(i>=0)nodes.splice(i,1);},submit(){requests.push(this);}};
    return node;
  }
  const window={addEventListener:(type,fn)=>listeners.add(fn),removeEventListener:(type,fn)=>listeners.delete(fn)};
  const document={currentScript:{src:'https://derka1385.github.io/hinking.sasse/site/assets/js/committee-delivery.js'},createElement:element,body:{append(...items){nodes.push(...items);}}};
  const fetchCalls=[];
  const context=vm.createContext({window,document,location:{href:'https://derka1385.github.io/hinking.sasse/apply/',origin:'https://derka1385.github.io'},URL,crypto:{randomUUID},setTimeout,clearTimeout,fetch:async(url,opts)=>{fetchCalls.push({url:String(url),opts});return state.fetchResponse;}});
  vm.runInContext(transport,context);
  return {api:window.HikingCommitteeDelivery,nodes,listeners,requests,state,fetchCalls,deliver:(origin,data)=>{for(const fn of [...listeners])fn({origin,data});}};
}

test('Gmail relay sends all selected current role labels to the fixed inbox with applicant Reply-To',()=>{
  const r=relay(), input=application();input.to='attacker@example.com';
  const {data,origin}=r.post(input);
  assert.equal(data.ok,true);assert.match(data.reference,/^HC-[A-Z0-9]{12}$/);assert.equal(origin,input.returnOrigin);
  assert.equal(r.emails.length,1);assert.equal(r.emails[0].to,'board@example.com');assert.equal(r.emails[0].replyTo,input.email);
  for(const id of input.roles)assert.ok(r.emails[0].body.includes(roles.find(x=>x.id===id).name));
});

test('Retry of identical application returns its reference and does not send a duplicate email',()=>{
  const r=relay(),input=application();const first=r.post(input).data;
  const second=r.post({...input,nonce:randomUUID()}).data;
  assert.equal(second.ok,true);assert.equal(first.reference,second.reference);assert.equal(r.emails.length,1);
  assert.equal(r.post({...input,experience:'Different answers'}).data.ok,false);assert.equal(r.emails.length,1);
});

test('Invalid fields, retired roles, bot honeypot, and missing consent cannot trigger email',()=>{
  for(const change of [{roles:['head-hiking-mountaineering']},{email:'x@example.com\r\nBcc:spam@example.com'},{website:'spam'},{contactConsent:false},{hasExperience:'yes',experience:''}]){
    const r=relay();assert.equal(r.post({...application(),...change}).data.ok,false);assert.equal(r.emails.length,0);
  }
});

test('Provider failures and exhausted quota never produce a success receipt or leak internal details',()=>{
  const r=relay();r.state.failMail=true;
  const result=r.post(application()).data;assert.equal(result.ok,false);assert.ok(!result.error.includes('private details'));assert.equal(r.state.released,1);
  r.state.failMail=false;r.state.quota=0;assert.equal(r.post(application()).data.ok,false);assert.equal(r.emails.length,0);
});

test('Unconfigured relay and unapproved return origins cannot trigger email',()=>{
  const r=relay();r.properties.delete('COMMITTEE_EMAIL');assert.equal(r.post(application()).data.ok,false);
  const r2=relay();assert.equal(r2.post({...application(),returnOrigin:'https://attacker.example'}),undefined);assert.equal(r2.emails.length,0);
});

test('Browser resolves configuration under the GitHub project subpath',async()=>{
  const b=browser();b.state.fetchResponse={ok:true,json:async()=>configuration};
  await b.api.loadConfiguration();assert.equal(b.fetchCalls[0].url,'https://derka1385.github.io/hinking.sasse/site/data/committee-delivery.json');
});

test('Browser ignores spoofed or unrelated messages and accepts only its confirmed Google receipt',async()=>{
  const b=browser(),input=application();let settled=false;
  const pending=b.api.send(input,configuration,{timeoutMs:1000});pending.then(()=>settled=true);
  const sent=JSON.parse(b.requests[0].children[0].value);
  const result={type:'hiking-application-result',ok:true,nonce:sent.nonce,requestKey:input.requestKey,reference:'HC-ABCDEF123456'};
  b.deliver('https://attacker.example',result);b.deliver('https://script.googleusercontent.com',{...result,nonce:'unrelated'});
  await new Promise(resolve=>setTimeout(resolve,5));assert.equal(settled,false);
  b.deliver('https://n-example-script.googleusercontent.com',result);
  assert.equal((await pending).reference,result.reference);assert.equal(b.nodes.length,0);assert.equal(b.listeners.size,0);
});

test('Missing confirmation times out, removes temporary frames, and never reports success',async()=>{
  const b=browser();await assert.rejects(b.api.send(application(),configuration,{timeoutMs:10}),/could not confirm delivery/);
  assert.equal(b.nodes.length,0);assert.equal(b.listeners.size,0);
});

test('Google validation errors remain actionable in the form',async()=>{
  const b=browser(),input=application();const pending=b.api.send(input,configuration,{timeoutMs:1000});const sent=JSON.parse(b.requests[0].children[0].value);
  b.deliver('https://script.googleusercontent.com',{type:'hiking-application-result',ok:false,nonce:sent.nonce,requestKey:input.requestKey,error:'Choose a valid role.',fields:{roles:'Choose a valid role.'}});
  await assert.rejects(pending,error=>error.message==='Choose a valid role.'&&error.fields.roles==='Choose a valid role.');
});

test('Local API retains structured server validation and rejects HTML error pages',async()=>{
  const b=browser();b.state.fetchResponse={ok:false,json:async()=>({error:'Invalid email.',fields:{email:'Invalid email.'}})};
  await assert.rejects(b.api.send(application(),{type:'local',url:'/api/committee/apply'}),e=>e.fields.email==='Invalid email.');
  b.state.fetchResponse={ok:false,json:async()=>{throw new Error('HTML page');}};
  await assert.rejects(b.api.send(application(),{type:'local',url:'/api/committee/apply'}),/service is unavailable/);
});
