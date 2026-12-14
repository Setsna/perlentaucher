/* Prüft firebase/firestore.rules.beispiel im lokalen Firestore-Emulator: Sperre der Klasse,
   Sperre für einzelne Kinder (plattformenZu), Testkind, Protokoll, Abstand zum Firebase-Limit
   von 1000 Ausdrücken je Anfrage. Die echte Datenbank wird nie berührt.

     java -jar <cloud-firestore-emulator.jar> --host 127.0.0.1 --port 8099
     node tools/test/regeln-test.mjs [alte-regeln-datei]

   Mit einer alten Regeldatei läuft eine Gegenprobe: Sie darf die Kindersperre nicht kennen. */
import fs from 'fs';
const B='http://127.0.0.1:8099',P='demo-kindsperre',D=`${B}/v1/projects/${P}/databases/(default)/documents`;
const lies=p=>fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n').replace(/in \[\s*'[^']+@[^']+'/,"in ['lehrer@example.com'");
const neu=lies(new URL('../../firebase/firestore.rules.beispiel',import.meta.url));
const lehrer=neu.match(/in \[\s*'([^']+@[^']+)'/)[1], dom=neu.match(/email == code \+ '([^']+)'/)[1];
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const tok=(m,v=true)=>`${b64({alg:'none',typ:'JWT'})}.${b64({iss:'https://securetoken.google.com/'+P,aud:P,sub:m,user_id:m,iat:1,exp:9999999999,email:m,email_verified:v,firebase:{sign_in_provider:'password'}})}.`;
const val=v=>v===null?{nullValue:null}:typeof v==='boolean'?{booleanValue:v}:typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}):typeof v==='string'?{stringValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(val)}}:{mapValue:{fields:fel(v)}};
const fel=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,val(v)]));
const regeln=async t=>{const r=await fetch(`${B}/emulator/v1/projects/${P}:securityRules`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({rules:{files:[{name:'f',content:t}]}})});if(!r.ok)throw new Error(await r.text());};
const put=async(pf,d,t)=>{const r=await fetch(`${D}/${pf}`,{method:'PATCH',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({fields:fel(d)})});const x=await r.text();return {ok:r.ok,s:r.status,x};};
const get=async(pf,t)=>(await fetch(`${D}/${pf}`,{headers:{authorization:'Bearer '+t}})).status;
const K=c=>tok(c+dom,false), L=tok(lehrer);
const voll=(fn)=>{const ks=[...neu.match(new RegExp('function '+fn+'\\(\\) \\{\\s*return \\[([^\\]]*)\\]'))[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);return {stempel:Object.fromEntries(ks.map(k=>[k,9])),runden:Object.fromEntries(ks.map(k=>[k,7])),angelegt:1,geaendert:9};};
const st={zs:['zahlenschwarm',{klasse:3,aufgaben:{},schwarm:{},stempel:{},zeit:{},geaendert:1}],fp:['flaschenpost',{stationen:{},stempel:{},zeit:{},kannIch:{},angelegt:2,geaendert:2}],ra:['riffakten',{erledigt:{},stempel:{},zeit:{},eintraege:{},abzeichen:'',angelegt:2,geaendert:2}],sw:['seesternwerkstatt',{tangram:{geloest:{}},spiegeln:{runden:{}},band:{runden:{}},stempel:{},angelegt:2,geaendert:2}],kr:['korallenriff',{done:{},stempel:{},zeit:{},ziele:{},angelegt:2,geaendert:2}],
cb:['chancenbucht',voll('cbSchluessel')],lu:['leuchtturmuhr',voll('luSchluessel')],kw:['kieselwaage',voll('kwSchluessel')],wg:['walgesang',voll('wgSchluessel')],ze:['zeitenstrom',voll('zeSchluessel')],sa:['satzwerft',voll('saSchluessel')],an:['abyss',{spielstand:'{}',angelegt:1,geaendert:2}]};
let g=0,f=0;const pr=(n,o,e='')=>{o?g++:f++;if(!o)console.log('FEHLER',n,e);};
const alle=Object.values(st).map(x=>x[0]);const frei=w=>put('oeffentlich/plattformen',{...Object.fromEntries(alle.map(k=>[k,w])),geaendert:1},L);
await regeln(neu);
pr('frei',(await frei(true)).ok);
await put('kinder/aaaa2222',{vorname:'A',plattformenZu:alle},L);await put('kinder/bbbb3333',{vorname:'B'},L);await put('kinder/cccc4444',{vorname:'C',testkind:true,plattformenZu:['walgesang']},L);await put('kinder/dddd5555',{vorname:'D',plattformenZu:[]},L);await put('kinder/eeee6666',{vorname:'E',plattformenZu:['walgesang']},L);
for(const [k,[s,d]] of Object.entries(st)){let r=await put(`${k}_stand/bbbb3333`,d,K('bbbb3333'));pr(s+' frei schreibt',r.ok,r.x.slice(0,300));r=await put(`${k}_stand/bbbb3333`,{...d,geaendert:10},K('bbbb3333'));pr(s+' frei aendert',r.ok,r.x.slice(0,300));
 r=await put(`${k}_stand/aaaa2222`,d,K('aaaa2222'));pr(s+' gesperrt abgelehnt',r.s===403,r.s);pr(s+' leere Liste schreibt',(await put(`${k}_stand/dddd5555`,d,K('dddd5555'))).ok);
 r=await put(`${k}_stand/eeee6666`,d,K('eeee6666'));pr(s+' nur Walgesang zu',r.ok===(k!=='wg'),r.s);}
await frei(false);
for(const [k,[s,d]] of Object.entries(st)){pr(s+' Klasse zu',(await put(`${k}_stand/bbbb3333`,d,K('bbbb3333'))).s===403);const r=await put(`${k}_stand/cccc4444`,d,K('cccc4444'));pr(s+' Testkind',r.ok===(k!=='wg'),r.s);}
pr('liest eigenen Stand',[200,404].includes(await get('wg_stand/eeee6666',K('eeee6666'))));pr('liest eigenes kinder',await get('kinder/eeee6666',K('eeee6666'))===200);pr('liest fremdes nicht',await get('kinder/aaaa2222',K('eeee6666'))===403);
pr('Kind hebt Sperre nicht auf',(await put('kinder/eeee6666',{vorname:'E'},K('eeee6666'))).s===403);
pr('Perlentaucher geht',(await put('fortschritt/aaaa2222',{xp:1},K('aaaa2222'))).ok);
const pro=async(a,t=L,w=lehrer)=>{const r=await fetch(`${B}/v1/projects/${P}/databases/(default)/documents:commit`,{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({writes:[{update:{name:`projects/${P}/databases/(default)/documents/protokoll/x${Math.random()}`,fields:fel({aktion:a,codes:['eeee6666'],plattformen:['walgesang'],anzahl:1,wer:w})},updateTransforms:[{fieldPath:'zeit',setToServerValue:'REQUEST_TIME'}]}]})});return r.status;};
pr('Protokoll zu',await pro('kind_plattform_zu')===200);pr('Protokoll offen',await pro('kind_plattform_offen')===200);pr('Protokoll fremd',await pro('quatsch')===403);pr('Protokoll Kind',await pro('kind_plattform_zu',K('eeee6666'))===403);
console.log(`Emulator: ${g} von ${g+f}`);
// Abstand zum Limit von 1000 Ausdruecken
await frei(true);for(const k of ['wg','ze','sa','cb','lu','kw']){let lo=0,hi=160;while(hi-lo>4){const m=(lo+hi)>>1;await regeln(neu.replace(`plattformSchreibbar('${st[k][0]}', code)`,x=>x+' && true'.repeat(m)));(await put(`${k}_stand/bbbb3333`,{...st[k][1],geaendert:11},K('bbbb3333'))).ok?lo=m:hi=m;}console.log('Luft',st[k][0],'ca.',lo,'zusaetzliche Bedingungen');}
if(process.argv[2]){await regeln(lies(process.argv[2]));pr('Gegenprobe alte Regeln lassen durch',(await put('wg_stand/eeee6666',st.wg[1],K('eeee6666'))).ok);pr('Gegenprobe Protokoll alt',await pro('kind_plattform_zu')===403);}console.log(`Gesamt: ${g} von ${g+f}`);process.exit(f?1:0);
