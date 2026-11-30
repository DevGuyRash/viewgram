import { build } from 'esbuild';
import { writeTaxonomyData } from './taxonomy-data.mjs';
await writeTaxonomyData();
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
await mkdir('dist', {recursive:true});
const licenseBanner = `/*!\n${(await readFile('LICENSE', 'utf8')).trim()}\n*/`;
const pluginBuild = await build({entryPoints:['src/main.ts'],outfile:'dist/main.js',bundle:true,external:['obsidian','@codemirror/state','@codemirror/view','@codemirror/commands','@codemirror/language','@lezer/highlight'],platform:'browser',format:'cjs',target:'es2022',minify:true,banner:{js:licenseBanner},metafile:true,write:false});
// Check the resolved input graph, including reexports and literal dynamic imports.
const unexpectedInputs = Object.keys(pluginBuild.metafile.inputs).filter(input => {
  const path = relative(process.cwd(), resolve(input)).split(sep).join('/');
  return !path.startsWith('src/') && !path.split('/').includes('node_modules');
});
if (unexpectedInputs.length) throw new Error(`Plugin inputs must be source under src/ or package dependencies: ${unexpectedInputs.join(', ')}`);
for (const output of pluginBuild.outputFiles) await writeFile(output.path, output.contents);
await copyFile('manifest.json','dist/manifest.json');
await build({entryPoints:['src/styles.css'],outfile:'dist/styles.css',bundle:true,banner:{css:licenseBanner}});
await build({entryPoints:['demo/demo.ts'],outfile:'demo/viewer.js',bundle:true,loader:{'.mmd':'text'},minify:true,platform:'browser',format:'esm',target:'es2022',banner:{js:licenseBanner}});

const [demoTemplate, demoStyles, demoScript] = await Promise.all([
  readFile('demo/index.html', 'utf8'),
  readFile('dist/styles.css', 'utf8'),
  readFile('demo/viewer.js', 'utf8'),
]);
// Replacement functions keep $& and other replacement tokens in bundled text literal.
const demoHtml = demoTemplate
  .replace('<link rel="stylesheet" href="/src/styles.css">', () => `<style>${demoStyles}</style>`)
  .replace('<script type="module" src="/demo/viewer.js"></script>', () => `<script type="module">${demoScript.replaceAll('</script', '<\\/script')}</script>`);
await writeFile('demo/standalone.html',demoHtml);
