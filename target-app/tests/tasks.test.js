const request = require('supertest');
const app = require('../app');
const taskStore = require('../taskStore');

beforeEach(() => {
  taskStore.clear();
});

describe('GET /health', () => {
  test('should return health status', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body).toHaveProperty('timestamp');
  });
});

describe('POST /api/tasks', () => {
  test('should create a new task with valid data', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: 'Test Task', description: 'A test', priority: 'high' });

    expect(res.status).toBe(201);
    expect(res.body.data).toHaveProperty('id');
    expect(res.body.data.title).toBe('Test Task');
    expect(res.body.data.priority).toBe('high');
    expect(res.body.data.status).toBe('pending');
  });

  test('should return 400 when title is missing', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ description: 'No title' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('should return 400 for invalid status', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: 'Test', status: 'invalid' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('should return 400 for invalid priority', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: 'Test', priority: 'urgent' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });
});

describe('GET /api/tasks', () => {
  test('should return empty array initially', async () => {
    const res = await request(app).get('/api/tasks');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.count).toBe(0);
  });

  test('should return all tasks', async () => {
    await request(app).post('/api/tasks').send({ title: 'Task 1' });
    await request(app).post('/api/tasks').send({ title: 'Task 2' });

    const res = await request(app).get('/api/tasks');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.count).toBe(2);
  });

  test('should filter tasks by status', async () => {
    await request(app).post('/api/tasks').send({ title: 'Task 1', status: 'pending' });
    await request(app).post('/api/tasks').send({ title: 'Task 2', status: 'done' });

    const res = await request(app).get('/api/tasks?status=done');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].status).toBe('done');
  });

  test('should filter tasks by priority', async () => {
    await request(app).post('/api/tasks').send({ title: 'Task 1', priority: 'high' });
    await request(app).post('/api/tasks').send({ title: 'Task 2', priority: 'low' });

    const res = await request(app).get('/api/tasks?priority=high');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].priority).toBe('high');
  });
});

describe('GET /api/tasks/:id', () => {
  test('should return a task by id', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Find Me' });
    const id = createRes.body.data.id;

    const res = await request(app).get(`/api/tasks/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Find Me');
  });

  test('should return 404 for non-existent task', async () => {
    const res = await request(app).get('/api/tasks/999');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });
});

describe('PUT /api/tasks/:id', () => {
  test('should update a task', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Original' });
    const id = createRes.body.data.id;

    const res = await request(app)
      .put(`/api/tasks/${id}`)
      .send({ title: 'Updated', status: 'done' });

    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Updated');
    expect(res.body.data.status).toBe('done');
  });

  test('should return 404 for non-existent task', async () => {
    const res = await request(app)
      .put('/api/tasks/999')
      .send({ title: 'Nope' });
    expect(res.status).toBe(404);
  });

  test('should return 400 for invalid status update', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Test' });
    const id = createRes.body.data.id;

    const res = await request(app)
      .put(`/api/tasks/${id}`)
      .send({ status: 'invalid' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/tasks/:id', () => {
  test('should delete a task', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Delete Me' });
    const id = createRes.body.data.id;

    const res = await request(app).delete(`/api/tasks/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Task deleted successfully');

    // Verify it's gone
    const getRes = await request(app).get(`/api/tasks/${id}`);
    expect(getRes.status).toBe(404);
  });

  test('should return 404 for non-existent task', async () => {
    const res = await request(app).delete('/api/tasks/999');
    expect(res.status).toBe(404);
  });
});

describe('404 handling', () => {
  test('should return 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Route not found');
  });
});
