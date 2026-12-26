// Node 24+ loads the same TypeScript transition logic as the ArkUI fields.
const assert = require('node:assert/strict');
const { SettingsInput } = require('../examples/QuickStart/entry/src/main/ets/pages/SettingsInput.ts');
const ime = new SettingsInput();
const values = { name: '小', city: '' };
let commits = 0;
function change(field, value, marked = '') {
  if (ime.shouldCommit(field, values[field], value, marked)) {
    values[field] = value;
    commits++;
  }
}

change('name', '小n', 'n');
change('name', '小ni', 'ni');
assert.ok(ime.composing);
assert.equal(values.name, '小');
change('name', '小');
assert.ok(!ime.composing);
assert.equal(commits, 0);
change('name', '小ni', 'ni');
change('name', '小妮');
change('name', '小妮');
assert.equal(commits, 1);
assert.ok(!ime.composing);
change('city', 'hang', 'hang');
ime.blur('name');
assert.ok(ime.composing);
ime.blur('city');
assert.ok(!ime.composing);
assert.equal(commits, 1);
change('city', '杭州');
change('name', '');
assert.equal(commits, 3);
assert.deepEqual(values, { name: '', city: '杭州' });
console.log('PASS simulated preview changes, cancellation, single commit, blur, late commit and deletion');
