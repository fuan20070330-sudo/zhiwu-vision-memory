import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/voice.js', import.meta.url), 'utf8');
let startCalled = 0;
let continuousValue = null;
class FakeRecognition {
  constructor() { this.continuous = false; }
  start() { startCalled++; continuousValue = this.continuous; }
  stop() {}
  abort() {}
}
const status = { textContent: '', className: '' };
const button = { classList: { toggle() {} }, setAttribute() {}, title: '' };
const context = vm.createContext({
  window: { SpeechRecognition: FakeRecognition, addEventListener: () => {} },
  navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Mobile)' },
  document: { getElementById: id => id === 'voiceStatus' ? status : (id === 'voiceSearchBtn' ? button : null) },
  setTimeout: () => 1,
  clearTimeout: () => {},
  toast: () => {},
  console
});
vm.runInContext(source, context);
context.startVoiceRecognition();
assert.equal(startCalled, 1, 'mobile recognition must start synchronously');
assert.equal(continuousValue, false, 'mobile recognition must not use continuous mode');
assert.ok(status.textContent.includes('正在启动语音识别'));
console.log('mobile voice start tests: ok');