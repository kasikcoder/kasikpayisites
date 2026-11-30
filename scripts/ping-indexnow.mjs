#!/usr/bin/env node
import { origin, pages } from '../src/seo.mjs';
import { indexNowKey } from './site-seo.mjs';

const host = new URL(origin).host;
const urlList = Object.keys(pages).map((path) => origin + path);

const payload = {
  host,
  key: indexNowKey,
  keyLocation: `${origin}/${indexNowKey}.txt`,
  urlList,
};

const response = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
});

console.log(`IndexNow submitted ${urlList.length} URLs for ${host}: HTTP ${response.status} ${response.statusText}`);
if (!response.ok) {
  const body = await response.text().catch(() => '');
  if (body) console.error(body);
  process.exitCode = 1;
}
