import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));

test('firestore.rules enforces global default-deny catch-all and rules_version 2', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 4);
  for (const p of paths) {
    const matchTarget = p.replace(/^\//, '');
    assert.ok(rulesText.includes(`match /${matchTarget}`), `Missing match block for ${p}`);
  }
});

test('firestore.rules enforces email_verified gate, ID validation, and no blanket list reads', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.doesNotMatch(rulesText, /allow list:\s*if\s+isSignedIn\(\)\s*;/);
  assert.doesNotMatch(rulesText, /allow read:\s*if\s+isSignedIn\(\)\s*;/);
});

test('firestore.rules blocks shadow fields (like apiKey) and enforces immutable ownerId and request.time', () => {
  assert.match(rulesText, /hasOnly\(\['id', 'ownerId', 'providerType', 'label', 'region', 'enabled', 'createdAt', 'updatedAt'\]\)/);
  assert.doesNotMatch(rulesText, /apiKey/);
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
});

test('firestore.rules allows both verified owner emails while denying unverified or arbitrary admin elevation', () => {
  assert.match(rulesText, /gargrinki2185@gmail\.com/);
  assert.match(rulesText, /rohangarggg@gmail\.com/);
  assert.match(rulesText, /function isBootstrappedOwner\(\)\s*\{\s*return isVerifiedUser\(\)/);
});

