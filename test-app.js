'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { addStory, readStore, updateStoryUserFields } = require('./add-story');
const { createServer } = require('./server');

function request(port, method, reqPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode, headers: res.headers, text });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  // 1. Validate real data/stories.json
  const realStore = readStore(__dirname);
  assert.strictEqual(realStore.stories.length, 3, 'Expected 3 initial stories (#1-#3)');
  assert.deepStrictEqual(
    realStore.stories.map((s) => s.dayNumber),
    [1, 2, 3],
    'Expected sequential day numbers 1, 2, 3'
  );

  // 2. Test addStory, duplicate rejection, learned.md sync, and HTTP API in an isolated temp dir
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'daily-curiosity-test-'));
  fs.mkdirSync(path.join(tmpDir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'web'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'data', 'stories.json'), path.join(tmpDir, 'data', 'stories.json'));
  fs.copyFileSync(path.join(__dirname, 'learned.md'), path.join(tmpDir, 'learned.md'));
  fs.copyFileSync(path.join(__dirname, 'web', 'index.html'), path.join(tmpDir, 'web', 'index.html'));

  const server = createServer(tmpDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    // Health & stories GET
    const health = await request(port, 'GET', '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(JSON.parse(health.text).count, 3);

    // Static page & traversal protection
    const home = await request(port, 'GET', '/');
    assert.strictEqual(home.status, 200);
    assert(home.text.includes('Curio'));

    const traversal = await request(port, 'GET', '/..%2Fserver.js');
    assert.strictEqual(traversal.status, 403);

    // POST new child story (branching off Day #1)
    const createdRes = await request(port, 'POST', '/api/stories', {
      title: 'Vụ tự đánh đắm hạm đội Đức ở Scapa Flow (1919)',
      shortTitle: 'Scapa Flow 1919',
      summary: 'Mật lệnh bằng cờ hiệu đánh chìm 74 tàu chiến trong một buổi sáng.',
      domain: 'Sự kiện lịch sử kỳ quặc',
      hook: 'Chỉ bằng một dòng cờ hiệu ngắn ngủi...',
      body: ['Đoạn 1 câu chuyện.', 'Đoạn 2 câu chuyện.'],
      twist: ['Cú twist lịch sử.'],
      parentId: 'day-1',
      parentRabbitHoleId: 'rh-1-1',
      relatedIds: ['day-1'],
    });
    assert.strictEqual(createdRes.status, 201);
    const created = JSON.parse(createdRes.text);
    assert.strictEqual(created.dayNumber, 4);
    assert.strictEqual(created.id, 'day-4');
    assert.strictEqual(created.parentId, 'day-1');

    // Verify learned.md was synced
    const learnedText = fs.readFileSync(path.join(tmpDir, 'learned.md'), 'utf8');
    assert(learnedText.includes('| #4 | Scapa Flow 1919 |'), 'learned.md should include #4');

    // Verify duplicate rejection
    const dupRes = await request(port, 'POST', '/api/stories', {
      title: 'Duplicate',
      shortTitle: 'scapa flow 1919',
      summary: 'dup',
      domain: 'Test',
      hook: 'h',
      body: ['b'],
    });
    assert.strictEqual(dupRes.status, 400);

    // PATCH favorite & personal note
    const patchRes = await request(port, 'PATCH', '/api/stories/day-4', {
      favorite: true,
      note: 'Rất ấn tượng!',
    });
    assert.strictEqual(patchRes.status, 200);
    const patched = JSON.parse(patchRes.text);
    assert.strictEqual(patched.favorite, true);
    assert.strictEqual(patched.note, 'Rất ấn tượng!');

    // Direct helper check
    const updated = updateStoryUserFields('day-1', { favorite: true }, tmpDir);
    assert.strictEqual(updated.favorite, true);
    assert.throws(() => addStory({ title: 'Missing fields' }, tmpDir), /Missing required field/);

    console.log('ALL TESTS PASSED (7 assertions verified)');
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
