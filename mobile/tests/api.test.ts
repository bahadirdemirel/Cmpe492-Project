import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, createApiClient } from '../src/api/client.ts';

test('requests preserve Django token auth, JSON body, and normalized base URL', async () => {
  const request = createApiClient('http://server/api///', async (url, options) => {
    assert.equal(url, 'http://server/api/auth/login/');
    assert.deepEqual(options?.headers, { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Token test-token' });
    assert.equal(options?.method, 'POST');
    assert.equal(options?.body, JSON.stringify({ username: 'listener', password: 'example' }));
    return Response.json({ user: { username: 'listener' } });
  });
  assert.deepEqual(await request('/auth/login/', { method: 'POST', token: 'test-token', body: { username: 'listener', password: 'example' } }),
    { user: { username: 'listener' } });
});

test('public requests omit token and content type', async () => {
  const request = createApiClient('http://server/api', async (_, options) => {
    assert.deepEqual(options?.headers, { Accept: 'application/json' });
    assert.equal(options?.body, undefined);
    return Response.json({ status: 'ok' });
  });
  await request('/health/');
});

test('logout accepts an empty 204 response', async () => {
  const request = createApiClient('http://server/api', async () => new Response(null, { status: 204 }));
  assert.equal(await request('/auth/logout/', { method: 'POST' }), null);
});

test('DRF field errors remain available for native form fields', async () => {
  const request = createApiClient('http://server/api', async () => Response.json({ password: ['Too short.', 'Too common.'] }, { status: 400 }));
  await assert.rejects(request('/auth/register/'), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 400);
    assert.equal(error.message, 'Please fix the highlighted fields.');
    assert.deepEqual(error.fieldErrors(), { password: 'Too short. Too common.' });
    return true;
  });
});

test('authentication failures keep their status for session invalidation', async () => {
  const request = createApiClient('http://server/api', async () => Response.json({ detail: 'Invalid token.' }, { status: 401 }));
  await assert.rejects(request('/auth/me/'), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 401);
    assert.equal(error.message, 'Invalid token.');
    assert.deepEqual(error.fieldErrors(), {});
    return true;
  });
});

test('invalid login credentials show DRF non-field errors', async () => {
  const request = createApiClient('http://server/api', async () => Response.json({ non_field_errors: ['Unable to log in.'] }, { status: 400 }));
  await assert.rejects(request('/auth/login/'), /Unable to log in\./);
});

test('non-JSON server errors produce a useful HTTP error', async () => {
  const request = createApiClient('http://server/api', async () => new Response('<html>Bad gateway</html>', { status: 502 }));
  await assert.rejects(request('/tracks/'), /HTTP 502/);
});

test('unreachable API produces a connection error while cancellation stays an abort', async () => {
  const offline = createApiClient('http://server/api', async () => { throw new TypeError('Network request failed'); });
  await assert.rejects(offline('/tracks/'), error => error instanceof ApiError && error.status === 0);
  const cancelled = createApiClient('http://server/api', async () => { throw new DOMException('Cancelled', 'AbortError'); });
  await assert.rejects(cancelled('/tracks/'), { name: 'AbortError' });
});
