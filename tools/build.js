// node tools/build.js  ->  komuzlab.html, the one page that gets published, from src/komuzlab.html: every
// <!--@include path--> is replaced by that file as it is (paths from the project root). No dependencies.
// Edit the files in src/, core/ and omr/, then build; never edit komuzlab.html by hand.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
function build() {
  return fs.readFileSync(path.join(ROOT, 'src', 'komuzlab.html'), 'utf8').replace(/<!--@include ([^>]+?)-->/g, (_, p) => {
    const text = fs.readFileSync(path.join(ROOT, p), 'utf8');
    if (/<\/script/i.test(text) && !/\.(html|css)$/.test(p)) throw new Error(p + ' contains </script>, which would end its script tag early');
    return text;
  });
}
if (require.main === module) {
  const out = build(), file = path.join(ROOT, 'komuzlab.html');
  fs.writeFileSync(file, out);
  console.log('komuzlab.html built: ' + Math.round(out.length / 1024) + ' KB');
}
module.exports = { build };
