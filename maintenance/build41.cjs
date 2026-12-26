// Node 24. Run with the repository root of EsotericSoftware/spine-runtimes
// at 77a5db0ec6d16331f5efbaa7662bba9355bd3424 (4.1.56) and destination assets/js.
const fs=require('node:fs'), path=require('node:path'), {stripTypeScriptTypes}=require('node:module')
const [root,out]=process.argv.slice(2)
const read=n=>fs.readFileSync(path.join(root,n),'utf8')
const license=read('LICENSE')
const units=[],symbols=new Set()
for (const pkg of ['spine-core','spine-webgl']){
 const src='spine-ts/'+pkg+'/src/'
 if(JSON.parse(read('spine-ts/'+pkg+'/package.json')).version!=='4.1.56')throw Error('wrong runtime')
 const list=Array.from(read(src+'index.ts').matchAll(/from ["']\.\/(.+?)\.js['"]/g),m=>m[1])
 if(pkg==='spine-core')list.unshift('polyfills','Utils','attachments/Sequence','attachments/HasTextureRegion')
 if(pkg==='spine-webgl')list.unshift('Vector3')
 for(const file of new Set(list)){
  const name=src+file+'.ts'
  const js=stripTypeScriptTypes(read(name),{mode:'transform'})
  // The pinned modules use only unaliased named imports. Isolate private
  // declarations and share the unique exported bindings across cyclic imports.
  const body=js.replace(/^import \{[^}]*\} from ['"][^'"]+['"];?\s*$/gm,line=>{
    if(/\bas\b/.test(line))throw Error(line)
    return ''
  }).replace(/^export \{\s*\};?$/gm,'')
  const names=Array.from(body.matchAll(/^export (?:class|var|const|function|let) (\w+)/gm),m=>m[1])
  for(const n of names){
   if(symbols.has(n))throw Error('duplicate '+n)
   symbols.add(n)
  }
  const code=body.replace(/^export (?=class|var|const|function|let)/gm,'')
  if(/^(import |export )/m.test(code))throw Error('unhandled module '+name)
  units.push('// '+name+'\n'+(names.length?'const {'+names.join(',')+'} = ':'')+'(()=>{\n'+code+'\nreturn {'+names.join(',')+'};\n})();')
 }
}
const result='/*\n'+license+'\n*/\n// spine-ts 4.1.56 · 77a5db0ec6d16331f5efbaa7662bba9355bd3424\n"use strict";\nvar spine41 = (()=>{\n'+units.join('\n')+'\nreturn {'+[...symbols].join(',')+'};\n})();\n'
const runtime=require('vm').runInNewContext(result+'\nspine41')
if(!runtime.SkeletonJson || !runtime.SkeletonBinary || !runtime.SceneRenderer)throw Error('missing runtime')
fs.writeFileSync(path.join(out,'spine-webgl-4.1.56.js'),result)
fs.writeFileSync(path.join(out,'SPINE-RUNTIMES-LICENSE.txt'),license)
console.log('built',units.length,'modules,',symbols.size,'symbols')
