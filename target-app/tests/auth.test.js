const request = require('supertest');
const app = require('../app');
const projectStore = require('../projectStore');

const USER_TOKEN = 'valid-token-user';
const ADMIN_TOKEN = 'valid-token-admin';

beforeEach(() => {
  projectStore.clear();
});

describe('Authentication Middleware', () => {
  test('should reject requests without Authorization header', async () => {
    const res = await request(app)
      .post('/api/projects')
      .send({ name: 'Test' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Authorization header is required');
  });

  test('should reject requests with wrong auth scheme', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', 'Basic dXNlcjpwYXNz')
      .send({ name: 'Test' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Invalid authorization format');
  });

  test('should reject expired/invalid tokens', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', 'Bearer expired-token-abc')
      .send({ name: 'Test' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Invalid or expired');
  });

  test('should accept valid user token', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Test' });

    expect(res.status).toBe(201);
  });

  test('should accept valid admin token', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ name: 'Test' });

    expect(res.status).toBe(201);
  });
});

describe('Authorization - requireAdmin', () => {
  test('should allow admin to delete projects', async () => {
    const createRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ name: 'To Delete' });
    const id = createRes.body.data.id;

    const res = await request(app)
      .delete(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);

    expect(res.status).toBe(200);
  });

  test('should deny non-admin from deleting projects', async () => {
    const createRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Protected' });
    const id = createRes.body.data.id;

    const res = await request(app)
      .delete(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${USER_TOKEN}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('Admin access required');
  });

  test('should set req.user with correct userId from token', async () => {
    // User token has userId 1
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'User Project' });

    expect(res.body.data.ownerId).toBe(1);

    // Admin token has userId 2
    const res2 = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ name: 'Admin Project' });

    expect(res2.body.data.ownerId).toBe(2);
  });
});

describe('Edge cases - Users Route', () => {
  test('should lowercase email on create', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Test', email: 'UPPER@CASE.COM' });

    expect(res.status).toBe(201);
    expect(res.body.data.email).toBe('upper@case.com');
  });

  test('should reject invalid role', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Test', email: 'test@test.com', role: 'superadmin' });

    expect(res.status).toBe(400);
  });
});
