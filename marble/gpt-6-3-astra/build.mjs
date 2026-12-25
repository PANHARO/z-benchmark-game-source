import {build} from 'esbuild'
import {readFileSync, writeFileSync,mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
const font=s=>readFileSync('node_modules/'+s+'.woff2').toString('base64')
const license=s=>readFileSync('node_modules/'+s+'/LICENSE','utf8')
const bundled=await build({entryPoints:['app.mjs'],target:'es2021',minify:true,bundle:true,format:'iife',legalComments:'inline',write:false})
const html=readFileSync('index.html','utf8')
.replace('FONT_MAIN',font('@fontsource-variable/manrope/files/manrope-latin-wght-normal'))
.replace('FONT_MONO',font('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal'))
.replace('APP_SCRIPT',()=>bundled.outputFiles[0].text.replaceAll('</script','<\\/script'))
.replace('</body>',()=>'<!--\n'+['three','@fontsource-variable/manrope','@fontsource/ibm-plex-mono'].map(license).join('\n').replaceAll('--','—')+'\n-->\n</body>')
const path=process.argv[2]||'dist/Kinetica.html'
mkdirSync(dirname(path),{recursive:true})
writeFileSync(path,html)
console.log(path,html.length)
