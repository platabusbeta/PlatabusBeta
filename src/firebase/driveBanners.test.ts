import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDriveImageUrls,
  buildDriveMultipartBody,
  inferImageMimeType,
  parseDriveApiError,
} from './driveBanners.ts';

test('buildDriveMultipartBody builds an RFC 2387 multipart/related payload with metadata and bytes', async () => {
  const payload = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const fileBlob = new Blob([payload], { type: 'image/png' });
  const { contentType, body } = buildDriveMultipartBody(
    { name: 'banner.png', mimeType: 'image/png', parents: ['folder-123'] },
    fileBlob,
    'image/png',
    'test_boundary_123'
  );

  assert.equal(contentType, 'multipart/related; boundary=test_boundary_123');
  assert.equal(body.type, 'multipart/related; boundary=test_boundary_123');

  const text = await body.text();
  assert.match(text, /--test_boundary_123\r\nContent-Type: application\/json; charset=UTF-8\r\n\r\n/);
  assert.match(text, /"name":"banner\.png"/);
  assert.match(text, /"parents":\["folder-123"\]/);
  assert.match(text, /--test_boundary_123\r\nContent-Type: image\/png\r\n\r\n/);
  assert.match(text, /\r\n--test_boundary_123--$/);
});

test('inferImageMimeType supports explicit image MIME types and extension fallbacks', () => {
  assert.equal(inferImageMimeType({ name: 'promo.bin', type: 'image/webp' }), 'image/webp');
  assert.equal(inferImageMimeType({ name: 'banner.JPG', type: '' }), 'image/jpeg');
  assert.equal(inferImageMimeType({ name: 'flyer.png', type: '' }), 'image/png');
  assert.equal(inferImageMimeType({ name: 'photo.heic', type: '' }), 'image/heic');
  assert.equal(inferImageMimeType({ name: 'doc.pdf', type: 'application/pdf' }), null);
  assert.equal(inferImageMimeType({ name: 'notes.txt', type: '' }), null);
});

test('parseDriveApiError extracts Google API JSON message and error reasons', () => {
  const raw = JSON.stringify({
    error: {
      code: 403,
      message: 'Request had insufficient authentication scopes.',
      status: 'PERMISSION_DENIED',
      errors: [{ reason: 'insufficientPermissions' }],
      details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }],
    },
  });
  const parsed = parseDriveApiError(raw, 403);
  assert.equal(parsed.message, 'Request had insufficient authentication scopes.');
  assert.deepEqual(parsed.reasons, [
    'PERMISSION_DENIED',
    'insufficientPermissions',
    'ACCESS_TOKEN_SCOPE_INSUFFICIENT',
  ]);

  const fallback = parseDriveApiError('plain gateway error', 502);
  assert.equal(fallback.message, 'plain gateway error');
  assert.deepEqual(fallback.reasons, []);
});

test('buildDriveImageUrls returns 3 HTTPS Google Drive candidate URLs', () => {
  const urls = buildDriveImageUrls('abc_123-XYZ');
  assert.equal(urls.length, 3);
  for (const url of urls) {
    assert.match(url, /^https:\/\//);
    assert.match(url, /abc_123-XYZ/);
  }
});
