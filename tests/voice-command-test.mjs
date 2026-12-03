import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/voice.js', import.meta.url), 'utf8');
const context = vm.createContext({ window: {}, console });
vm.runInContext(source, context);

const search = context.parseVoiceCommand('帮我查找卧室的充电线在哪里');
assert.equal(search.intent, 'search');
assert.equal(search.query, '卧室的充电线');

const add = context.parseVoiceCommand('添加两瓶牛奶放在冰箱');
assert.equal(add.intent, 'add');
assert.equal(add.name, '牛奶');
assert.equal(add.count, 2);
assert.equal(add.location, '冰箱');

const add2 = context.parseVoiceCommand('新增雨伞放在玄关柜');
assert.equal(add2.intent, 'add');
assert.equal(add2.name, '雨伞');
assert.equal(add2.location, '玄关柜');

const del = context.parseVoiceCommand('删除雨伞');
assert.equal(del.intent, 'delete');
assert.equal(del.query, '雨伞');

const del2 = context.parseVoiceCommand('把体温计删掉');
assert.equal(del2.intent, 'delete');
assert.equal(del2.query, '体温计');

assert.equal(context.voiceInferCategory('Type-C 充电线'), '数码');
assert.equal(context.voiceInferCategory('布洛芬胶囊'), '药品');
assert.equal(context.voiceInferCategory('纯牛奶'), '食品');
assert.equal(context.voiceParseNumber('两'), 2);
assert.equal(context.voiceParseNumber('十二'), 12);
assert.ok(context.voiceMemoryButtonHTML().includes('voiceSearchBtn'));
assert.ok(context.voiceMemoryButtonHTML().includes('toggleVoiceRecognition'));

console.log('voice command tests: ok');