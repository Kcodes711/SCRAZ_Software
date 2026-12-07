const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'public');
const paths = [
  'about.html',
  'admin.html',
  'business',
  'contact.html',
  'css',
  'dashboard.html',
  'images',
  'images.html',
  'index.html',
  'main.js',
  'news.html'
];

for (const relativePath of paths) {
  fs.cpSync(
    path.join(source, relativePath),
    path.join(root, relativePath),
    { recursive: true, force: true }
  );
}

console.log('Synced the public site to the GitHub Pages repository root.');
