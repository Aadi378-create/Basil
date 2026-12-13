const fs = require('node:fs')
const read = (f) => fs.readFileSync(f, 'utf8')
const html = () =>
  read('shell.html')
    .replace('/*THEME*/', () => read('style.css'))
    .replace('/*APP*/', () => read('entrance.js') + '\n' + read('app.js'))
module.exports = { html }
if (require.main === module) {
  fs.mkdirSync('generated', { recursive: true })
  fs.writeFileSync('generated/menu.html', html())
  const sharp = require('sharp')
  fs.mkdirSync('public', { recursive: true })
  async function artwork() {
    for (const n of ['front', 'room', 'food']) {
      const path = 'paintings/' + n
      const source = fs.existsSync(path + '.png') ? path + '.png' : Buffer.from(read(path + '.b64'), 'base64')
      await sharp(source)
        .webp({ quality: 87, effort: 5 })
        .toFile('public/' + n + '.webp')
    }
  }
  artwork().catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
}
