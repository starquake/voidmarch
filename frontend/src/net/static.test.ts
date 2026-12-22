import assert from 'node:assert/strict';
import { test } from 'node:test';

import { STATIC, fileUrls, versioned } from './static.ts';

const MAP = JSON.stringify({
  imports: {
    '/static/js/main.js': '/static/js/main.js?v=0123456789abcdef',
    '/static/assets/ship.png': '/static/assets/ship.png?v=fedcba9876543210',
  },
});

test("the page's import map gives each file's hashed URL", () => {
  const urls = fileUrls(MAP);
  assert.equal(versioned('/static/js/main.js', urls), '/static/js/main.js?v=0123456789abcdef');
  assert.equal(versioned('/static/assets/ship.png', urls), '/static/assets/ship.png?v=fedcba9876543210');
});

test('a URL the map does not name stays as it is', () => {
  const urls = fileUrls(MAP);
  assert.equal(versioned('/static/assets/missing.png', urls), '/static/assets/missing.png');
  assert.equal(versioned('/api/players', urls), '/api/players');
});

test('without a usable map every URL stays as it is', () => {
  for (const map of [undefined, null, '', 'not json', '{}', '{"imports":null}', '{"imports":{"/static/a.js":7}}']) {
    assert.equal(versioned('/static/a.js', fileUrls(map)), '/static/a.js', String(map));
  }
});

test('outside a browser the files are plain', () => {
  assert.equal(STATIC, '/static/');
  assert.equal(versioned('/static/js/main.js'), '/static/js/main.js');
});
