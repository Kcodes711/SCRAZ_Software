const path = require('node:path');
const express = require('express');
const helmet = require('helmet');

const app = express();
const publicDirectory = path.join(__dirname, 'public');
const port = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      formAction: ["'self'", 'https://docs.google.com'],
      frameAncestors: ["'self'"],
      frameSrc: ["'self'", 'https://docs.google.com'],
      imgSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com']
    }
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));
app.use(express.static(publicDirectory, {
  dotfiles: 'deny',
  index: 'index.html',
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
  setHeaders(response, filePath) {
    if (filePath.endsWith('.html')) {
      response.setHeader('Cache-Control', 'no-cache');
    }
  }
}));
app.use((request, response) => response.status(404).send('Page not found.'));

if (require.main === module) {
  app.listen(port, '0.0.0.0', () => {
    console.log(`SCRAZ is listening on port ${port}.`);
  });
}

module.exports = app;
