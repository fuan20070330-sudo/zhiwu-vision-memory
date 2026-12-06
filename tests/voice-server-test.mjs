import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/voice.js', import.meta.url), 'utf8');
let mediaCalls = 0;
let recorderStarts = 0;
class FakeMediaRecorder {
  constructor(stream, opts) { this.stream = stream; this.mimeType = opts?.mimeType || 'audio/webm'; this.state = 'inactive'; }
  start() { this.state = 'recording'; recorderStarts++; }
  stop() { this.state = 'inactive'; if (this.onstop) this.onstop(); }
}
FakeMediaRecorder.isTypeSupported = type => type.includes('webm');
const stream = { getTracks: () => [{ stop() {} }] };
const status = { textContent: '', className: '' };
const button = { classList: { toggle() {} }, setAttribute() {}, title: '' };
const context = vm.createContext({
  window: {
    APP_CONFIG: { VOICE_ENDPOINT: 'https://example.supabase.co/functions/v1/voice-transcribe' },
    addEventListener: () => {}
  },
  navigator: {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Mobile)',
    mediaDevices: { getUserMedia: async () => { mediaCalls++; return stream; } }
  },
  MediaRecorder: FakeMediaRecorder,
  document: { getElementById: id => id === 'voiceStatus' ? status : (id === 'voiceSearchBtn' ? button : null) },
  setTimeout: () => 1,
  clearTimeout: () => {},
  Promise,
  toast: () => {},
  console
});
vm.runInContext(source, context);
context.startVoiceRecognition();
await Promise.resolve();
await Promise.resolve();
assert.equal(mediaCalls, 1, 'mobile should request microphone for backend recording');
assert.equal(recorderStarts, 1, 'mobile should start MediaRecorder');
assert.ok(status.textContent.includes('正在录音'));
console.log('server voice recording tests: ok');