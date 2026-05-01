const request = require('supertest');
const app = require('../app');
const userStore = require('../userStore');

beforeEach(() => {
  userStore.clear();
});

describe('POST /api/users', () => {
  test('should create a new user with valid data', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Alice', email: 'alice@example.com' });

    expect(res.status).toBe(201);
    expect(res.body.data).toHaveProperty('id');
    expect(res.body.data.name).toBe('Alice');
    expect(res.body.data.email).toBe('alice@example.com');
    expect(res.body.data.role).toBe('user');
  });

  test('should create an admin user', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Bob', email: 'bob@example.com', role: 'admin' });

    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe('admin');
  });

  test('should return 400 when name is missing', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ email: 'test@example.com' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('should return 400 when email is missing', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Test' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('should return 400 for invalid email format', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Test', email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('should return 400 for duplicate email', async () => {
    await request(app)
      .post('/api/users')
      .send({ name: 'Alice', email: 'alice@example.com' });

    const res = await request(app)
      .post('/api/users')
      .send({ name: 'Alice2', email: 'alice@example.com' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('already exists');
  });
});

describe('GET /api/users', () => {
  test('should return empty array initially', async () => {
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.count).toBe(0);
  });

  test('should return all users', async () => {
    await request(app).post('/api/users').send({ name: 'A', email: 'a@test.com' });
    await request(app).post('/api/users').send({ name: 'B', email: 'b@test.com' });

    const res = await request(app).get('/api/users');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });
});

describe('GET /api/users/:id', () => {
  test('should return a user by id', async () => {
    const createRes = await request(app)
      .post('/api/users')
      .send({ name: 'Alice', email: 'alice@test.com' });
    const id = createRes.body.data.id;

    const res = await request(app).get(`/api/users/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Alice');
  });

  test('should return 404 for non-existent user', async () => {
    const res = await request(app).get('/api/users/999');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('User not found');
  });
});

describe('PUT /api/users/:id', () => {
  test('should update a user', async () => {
    const createRes = await request(app)
      .post('/api/users')
      .send({ name: 'Alice', email: 'alice@test.com' });
    const id = createRes.body.data.id;

    const res = await request(app)
      .put(`/api/users/${id}`)
      .send({ name: 'Alice Updated' });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Alice Updated');
  });

  test('should return 404 for non-existent user', async () => {
    const res = await request(app)
      .put('/api/users/999')
      .send({ name: 'Nobody' });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/users/:id', () => {
  test('should delete a user', async () => {
    const createRes = await request(app)
      .post('/api/users')
      .send({ name: 'Alice', email: 'alice@test.com' });
    const id = createRes.body.data.id;

    const res = await request(app).delete(`/api/users/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('User deleted successfully');
  });

  test('should return 404 for non-existent user', async () => {
    const res = await request(app).delete('/api/users/999');
    expect(res.status).toBe(404);
  });
});
