import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPublicUrlWithoutAdmin,
  isAdminEntryUrl,
  isVerifiedAdminUser,
} from './adminAccess';

test('detects private admin entry URLs cleanly while keeping official root public', () => {
  assert.equal(isAdminEntryUrl({ pathname: '/', search: '', hash: '' }), false);
  assert.equal(isAdminEntryUrl({ pathname: '/', search: '?tab=colonias', hash: '' }), false);
  assert.equal(isAdminEntryUrl({ pathname: '/', search: '?admin=0', hash: '' }), false);

  assert.equal(isAdminEntryUrl({ pathname: '/', search: '?admin', hash: '' }), true);
  assert.equal(isAdminEntryUrl({ pathname: '/', search: '?admin=1', hash: '' }), true);
  assert.equal(isAdminEntryUrl({ pathname: '/', search: '?panel=admin', hash: '' }), true);
  assert.equal(isAdminEntryUrl({ pathname: '/admin', search: '', hash: '' }), true);
  assert.equal(isAdminEntryUrl({ pathname: '/', search: '', hash: '#/admin' }), true);
  assert.equal(isAdminEntryUrl({ pathname: '/', search: '', hash: '#admin' }), true);
});

test('verifies strict admin email + emailVerified flag', () => {
  const adminEmail = 'vizj110601_26@cetis113.edu.mx';
  assert.equal(isVerifiedAdminUser(null, adminEmail), false);
  assert.equal(
    isVerifiedAdminUser({ email: adminEmail, emailVerified: false }, adminEmail),
    false
  );
  assert.equal(
    isVerifiedAdminUser({ email: 'otro@gmail.com', emailVerified: true }, adminEmail),
    false
  );
  assert.equal(
    isVerifiedAdminUser({ email: adminEmail, emailVerified: true }, adminEmail),
    true
  );
});

test('strips private admin query/hash/path tokens when returning to public site', () => {
  assert.equal(
    getPublicUrlWithoutAdmin({ pathname: '/', search: '?admin', hash: '' }),
    '/'
  );
  assert.equal(
    getPublicUrlWithoutAdmin({ pathname: '/admin', search: '', hash: '' }),
    '/'
  );
  assert.equal(
    getPublicUrlWithoutAdmin({ pathname: '/', search: '?foo=1&admin=1', hash: '#/admin' }),
    '/?foo=1'
  );
});
