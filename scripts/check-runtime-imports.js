#!/usr/bin/env node

'use strict';

const path = require('path');

async function main() {
  const root = path.resolve(__dirname, '..');
  require(path.join(root, 'dist/src/server/firefoxConnection.js'));
  require(path.join(root, 'dist/src/server/browserPublisher.js'));

  const { loadPuppeteer } = require(path.join(root, 'dist/src/utils/puppeteer.js'));
  const puppeteer = await loadPuppeteer();
  if (typeof puppeteer.connect !== 'function' ||
      typeof puppeteer.launch !== 'function' ||
      typeof puppeteer.TimeoutError !== 'function') {
    throw new Error('puppeteer-core did not expose the expected runtime API');
  }
}

main().catch(error => {
  console.error('Runtime import check failed:', error);
  process.exitCode = 1;
});
