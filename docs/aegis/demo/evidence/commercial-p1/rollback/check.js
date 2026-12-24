// new version writes a state folder; the base's review command then reads, approves and posts from it (fake Slack only)
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const NEW=process.argv[2],OLD=process.argv[3];
const n=(m)=>require(path.join(NEW,'apps/slack/src',m)), o=(m)=>require(path.join(OLD,'apps/slack/src',m));
(async()=>{
  const { startFakeSlack }=require(path.join(NEW,'apps/slack/e2e/fake-slack.js'));
  const slack=await startFakeSlack({ teamId: 'T0AAAA1' });
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-rollback-'));
  for (const d of ['state','guides']) fs.mkdirSync(path.join(root,d));
  fs.writeFileSync(path.join(root,'people.json'),'{}');
  const cfg=path.join(root,'config.json');
  fs.writeFileSync(cfg,JSON.stringify({stateDir:path.join(root,'state'),customers:[{id:'cust-a',teamId:'T0AAAA1',helpChannels:['C0HELPA'],itChannel:'C0ITA',guidesDir:path.join(root,'guides'),directory:{kind:'fake',file:path.join(root,'people.json')},devices:{jamf:null,fleet:null}}]}));
  const run=async(review,args)=>{let out='',err='';const code=await review.main([...args,'--config',cfg],{}, { out:(s)=>{out+=s;}, err:(s)=>{err+=s;} });return{code,out:out.slice(0,200),err:err.slice(0,300)};};
  const {Outbox}=n('outbox.js'); const box=new Outbox(path.join(root,'state'));
  const mk=(k)=>box.add({customerId:'cust-a',threadKey:`T0AAAA1:C0HELPA:170000000${k}.000100`,channel:'C0HELPA',threadTs:`170000000${k}.000100`,askerReply:`Reply ${k}.`,itNote:`Note ${k}.`,lookups:[],problems:[]});
  const a=mk(1),b=mk(2);
  const {reviewCode}=n('approval.js'); const {loadConfig}=n('config.js'); const cust=loadConfig(cfg).customers[0];
  console.log('new approve a',await run(n('review.js'),['approve',a.id,'--by','tech-1','--code',reviewCode(box.get(a.id),cust)]));
  console.log('new post a',await run(n('review.js'),['post',a.id,'--fake-slack',slack.apiUrl]));
  console.log('old list',await run(o('review.js'),['list']));
  console.log('old show b',(await run(o('review.js'),['show',b.id])).code);
  console.log('old approve b',await run(o('review.js'),['approve',b.id,'--by','tech-1']));
  console.log('old post b',await run(o('review.js'),['post',b.id,'--fake-slack',slack.apiUrl]));
  console.log('old post a again',await run(o('review.js'),['post',a.id,'--fake-slack',slack.apiUrl]));
  console.log('posts',slack.posts().map((c)=>[c.body.channel,c.body.thread_ts||null,c.body.text.slice(0,20)]));
  console.log('new again: list',await run(n('review.js'),['list']), 'post b', await run(n('review.js'),['post',b.id,'--fake-slack',slack.apiUrl]));
  await slack.close(); fs.rmSync(root,{recursive:true,force:true});
})().catch((e)=>{console.error('FAILED',e);process.exit(1);});
