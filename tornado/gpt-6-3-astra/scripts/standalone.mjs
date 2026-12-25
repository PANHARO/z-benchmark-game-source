import fs from 'node:fs'
import path from 'node:path'

// Inline the production build so the game can run directly from a local file.
const text = (file) => fs.readFileSync(file, 'utf8')
const read = (asset) => text(path.join('dist', asset))
const uri = (asset, type) =>
  'data:' + type + ';base64,' + fs.readFileSync(path.join('dist', asset)).toString('base64')
let html = read('index.html')
html = html.replace(
  /<script type="module" crossorigin src="([^"]+)"><\/script>/,
  (_, src) => '<script type="module">' + read(src).replaceAll('</script', '<\\/script') + '</script>',
)
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, src) => {
  const css = read(src).replace(/url\(([^)]+\.woff2?)\)/g, (_, asset) => {
    return 'url(' + uri(path.join(path.dirname(src), asset), 'font/' + path.extname(asset).slice(1)) + ')'
  })
  return '<style>' + css + '</style>'
})
html = html.replace(/\.\/assets\/[\w-]+\.svg/g, (asset) => uri(asset, 'image/svg+xml'))
const licenses = ['three', '@fontsource/lilita-one', '@fontsource/barlow', '@fontsource/bangers']
  .map((name) => name + '\n' + text('node_modules/' + name + '/LICENSE'))
  .join('\n\n')
html = html.replace(
  '</body>',
  () => '<script type="text/plain" id="licenses">' + licenses + '</script></body>',
)
if (html.includes('./assets/') || html.includes('crossorigin src='))
  throw Error('Unexpected external dependency in offline build')
const name = 'Twister Rush.html'
fs.writeFileSync(name, html)
console.log('Created ' + name + ' (' + Math.ceil(Buffer.byteLength(html) / 1024) + ' KiB)')
