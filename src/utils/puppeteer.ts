import type * as Puppeteer from 'puppeteer-core';

type PuppeteerModule = typeof Puppeteer;

const importEsm = new Function(
  'specifier',
  'return import(specifier)',
);

export async function loadPuppeteer(): Promise<PuppeteerModule> {
  return await importEsm('puppeteer-core') as PuppeteerModule;
}
