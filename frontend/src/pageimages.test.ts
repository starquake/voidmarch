import assert from 'node:assert/strict';
import { test } from 'node:test';

import { captainFacesUrl, decodePageImages, pageImageUrls, partIconUrl, portraitUrl } from './pageimages.ts';
import { DAMAGE_STATES } from './sim/loadout.ts';
import { PARTS } from './sim/parts.ts';
import { pickupFile } from './sprites.ts';

test('the boot decodes every picture the HUD can show: each portrait and each part icon (#555)', () => {
  const urls = pageImageUrls();
  for (const state of DAMAGE_STATES) {
    assert.ok(urls.includes(portraitUrl(state)), state);
  }
  for (const part of PARTS) {
    assert.ok(urls.includes(partIconUrl(pickupFile(part))), part);
  }
  assert.ok(urls.includes(captainFacesUrl()), "the captains' faces");
  assert.equal(new Set(urls).size, urls.length);
});

test('a part icon is its pickup strip', () => {
  assert.equal(partIconUrl('weapon-zapper'), '/static/assets/pickups/weapon-zapper.png');
});

test('decodes each picture, and a failed one holds nothing up', async () => {
  const decoded: string[] = [];
  const doc = {
    createElement: () => {
      const image = {
        src: '',
        decode: (): Promise<void> => {
          if (image.src === 'broken.png') {
            return Promise.reject(new Error('EncodingError'));
          }
          decoded.push(image.src);

          return Promise.resolve();
        },
      };

      return image;
    },
  } as unknown as Document;

  await decodePageImages(['a.png', 'broken.png', 'b.png'], doc);

  assert.deepEqual(decoded.sort(), ['a.png', 'b.png']);
});
