// GitHub Pages deployment for a dedicated, browser-only repository.
// Run from the project root. No credential is written to a file, URL or argument.
import {execFileSync} from 'node:child_process'
import {readFileSync,mkdirSync,realpathSync,mkdtempSync} from 'node:fs'
import {resolve,sep} from 'node:path'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {check,allowed,sha} from './release-check.mjs'

const argv=process.argv.slice(2)
const flag=k=>argv.includes('--'+k)
const opt=(k,def)=>argv.find(arg=>arg.startsWith('--'+k+'='))?.split('=')[1]||def
const repo=opt('repo','jianyou'),owner=opt('owner','EnjoyLura')
assert(/^[a-z0-9-]+$/i.test(owner)&&/^[a-z0-9][a-z0-9_-]*$/i.test(repo),'Invalid repository name')
assert(!repo.toLowerCase().endsWith('-source'),'Choose a separate runtime repository')
const slug=owner+'/'+repo,base='/repos/'+slug,url='https://github.com/'+slug+'.git'
const env={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}
const run=(script,args=[])=>execFileSync(process.execPath,[script,...args],{stdio:'inherit',windowsHide:true})
if(!flag('check')){
  run('scripts/build.mjs')
}
const pkg=check()
console.log('Jianyou',pkg.version,slug,pkg.names.length,'files,',pkg.size,'bytes')
if(flag('dry-run'))process.exit(0)
function credential(){
  if(process.env.GITHUB_TOKEN)return process.env.GITHUB_TOKEN
  const fields=execFileSync('git',['credential','fill'],{input:'protocol=https\nhost=github.com\n\n',encoding:'utf8',env,windowsHide:true,stdio:['pipe','pipe','ignore']})
  return fields.split(/\r?\n/).find(s=>s.startsWith('password='))?.slice(9)
}
const token=credential()
assert(token,'Sign in to Git Credential Manager or provide GITHUB_TOKEN')
async function api(path,method='GET',body,accept=[]){
  const res=await fetch('https://api.github.com'+path,{
    method,redirect:'error',signal:AbortSignal.timeout(45000),
    headers:{Authorization:'Bearer '+token,'User-Agent':'Jianyou-Pages','Accept':'application/vnd.github+json','Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined
  })
  if(accept.includes(res.status))return null
  const json=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(method+' '+path+' -> '+res.status+' '+(json.message||''))
  return json
}
const login=(await api('/user')).login
assert.equal(login.toLowerCase(),owner.toLowerCase(),'Authenticated GitHub account differs from --owner')
let remote=await api(base,'GET',null,[404])
if(!remote){
  if(!flag('create')||flag('check'))throw Error('Runtime repository does not exist. Use --create for its first publication.')
  remote=await api('/user/repos','POST',{name:repo,private:false,auto_init:false,description:'剑游 · 凌虚 | 御剑与遁光，穿过花海、河山与云霄。',has_issues:false,has_projects:false,has_wiki:false})
  console.log('Created',remote.html_url)
}
assert.equal(remote.full_name.toLowerCase(),slug.toLowerCase())
assert(!remote.private&&!remote.fork&&!remote.archived,'Expected a public, independent Pages repository')
assert.equal(remote.default_branch,'main','Only an independent main-branch release is supported')
let pages=await api(base+'/pages','GET',null,[404])
if(pages){
  assert(!pages.cname&&pages.source?.branch==='main'&&pages.source?.path==='/'&&pages.build_type!=='workflow','Existing Pages settings differ. Refusing to change another site.')
}
// This bare staging repository never contains source files or a checked-out work tree.
// Hash bytes via stdin to bypass local text filters and automatic CRLF conversion.
mkdirSync('work',{recursive:true})
const root=realpathSync('work')
assert(root.startsWith(realpathSync('.')+sep),'work must be local to this project')
const stage=mkdtempSync(resolve(root,'pages-'))
const gitEnv={...env,GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.https://github.com/.extraHeader',
 GIT_CONFIG_VALUE_0:'Authorization: Basic '+Buffer.from('x-access-token:'+token).toString('base64')}
for(const k of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_TRACE','GIT_TRACE_CURL','GIT_CURL_VERBOSE'])delete gitEnv[k]
function git(args,input){
  try{
    return execFileSync('git',args,{cwd:stage,input,encoding:'utf8',windowsHide:true,env:gitEnv,stdio:['pipe','pipe','pipe'],maxBuffer:8*1024*1024}).trim()
  }catch(e){
    // Do not dump the execution environment or credential-bearing request headers.
    const safe=String(e.stderr||'').replaceAll(token,'***').replaceAll(gitEnv.GIT_CONFIG_VALUE_0,'***')
    throw Error('Git '+args[0]+' failed. '+safe.slice(0,760))
  }
}
git(['init','--bare','-b','main','.'])
git(['remote','add','origin',url])
const existing=git(['ls-remote','--heads','origin'])
let parent='',before=''
if(existing){
  assert(!existing.includes('\n')&&existing.endsWith('\trefs/heads/main'),'Refusing to replace a multi-branch repository')
  git(['fetch','--depth=1','--no-tags','origin','refs/heads/main'])
  parent=git(['rev-parse','FETCH_HEAD'])
  const names=git(['ls-tree','-r','--name-only',parent]).split('\n')
  assert(names.every(allowed)&&names.includes('index.html')&&names.includes('SHA256SUMS'),'Unexpected files in target repository')
  assert(git(['show',parent+':index.html']).includes('window.JIANYOU='),'Target is not a Jianyou release')
  before=git(['rev-parse',parent+'^{tree}'])
}
const index=pkg.names.map(name=>{
  const data=readFileSync(resolve('dist',name))
  assert.equal(sha(data),pkg.digests.get(name),'Runtime changed after validation')
  const hash=git(['hash-object','-w','--stdin'],data)
  return '100644 blob '+hash+'\t'+name+'\n'
}).join('')
git(['read-tree','--empty'])
git(['update-index','--index-info'],index)
const tree=git(['write-tree'])
let commit=parent
if(before!==tree){
  if(flag('check'))throw Error('The live repository differs from dist/')
  commit=git(['commit-tree',tree,...parent?['-p',parent]:[],'-m','Publish Jianyou '+pkg.version])
  git(['update-ref','refs/heads/main',commit])
  git(['push','origin','refs/heads/main:refs/heads/main'])
  console.log('Pushed',commit)
}else console.log('Current release',commit)
assert(git(['ls-remote','--heads','origin','main']).startsWith(commit+'\t'),'Unexpected remote revision')
if(!pages){
  if(flag('check'))throw Error('Pages is not enabled')
  pages=await api(base+'/pages','POST',{build_type:'legacy',source:{branch:'main',path:'/'}})
}
if(flag('rebuild')&&!flag('check'))await api(base+'/pages/builds','POST')
const deadline=Date.now()+600000
let last='',published=false,site
while(Date.now()<deadline){
  try{
    pages=await api(base+'/pages')
    const build=await api(base+'/pages/builds/latest','GET',null,[404])
    const status=build?.status||pages.status||'queued'
    const note=status+' '+(build?.commit?.slice(0,10)||'')
    if(note!==last){console.log('Pages',note);last=note}
    if(build?.commit===commit&&status==='errored')throw Error('Build failed: '+(build.error?.message||'unknown'))
    if(build?.commit===commit&&status==='built'&&pages.status==='built'){
       site=new URL(pages.html_url)
       site.protocol='https:'
       if(!site.pathname.endsWith('/'))site.pathname+='/'
       published=true
       break
    }
  }catch(e){
    if(!/fetch failed|timeout|timed out|-> 5/i.test(e.message))throw e
  }
  await delay(4500)
}
assert(published,'Timed out waiting for the Pages build')
// The .nojekyll marker is checked in Git. All public content including
// SHA256SUMS must match the build after HTTP decompression.
const live=pkg.names.filter(k=>k!=='.nojekyll')
async function verifyOne(name){
  const href=new URL(name,site)
  href.searchParams.set('v',pkg.version)
  let error=''
  for(let i=0;i<10;i++){
    try{
      const res=await fetch(href,{cache:'no-store',signal:AbortSignal.timeout(32000)})
      if(!res.ok){await res.body?.cancel();throw Error('HTTP '+res.status)}
      const bytes=Buffer.from(await res.arrayBuffer())
      if(sha(bytes)===pkg.digests.get(name))return
      throw Error('SHA-256 mismatch')
    }catch(e){error=e.message}
    await delay(2200+750*i)
  }
  throw Error(name+': '+error)
}
await verifyOne('index.html')
const todo=live.filter(k=>k!=='index.html')
await Promise.all(Array.from({length:4},async()=>{
 while(todo.length)await verifyOne(todo.shift())
}))
console.log('Verified',live.length,'public files with SHA-256.',site.href+'?v='+pkg.version)
