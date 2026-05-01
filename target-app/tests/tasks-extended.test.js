const request = require('supertest');
const app = require('../app');
const taskStore = require('../taskStore');

beforeEach(() => {
  taskStore.clear();
});

describe('PATCH /api/tasks/batch', () => {
  test('should batch update multiple tasks', async () => {
    const t1 = await request(app).post('/api/tasks').send({ title: 'Task 1' });
    const t2 = await request(app).post('/api/tasks').send({ title: 'Task 2' });
    const t3 = await request(app).post('/api/tasks').send({ title: 'Task 3' });

    const res = await request(app)
      .patch('/api/tasks/batch')
      .send({
        ids: [t1.body.data.id, t2.body.data.id, t3.body.data.id],
        update: { status: 'done' },
      });

    expect(res.status).toBe(200);
    expect(res.body.data.updated).toHaveLength(3);
    expect(res.body.data.updated[0].status).toBe('done');
    expect(res.body.data.notFound).toHaveLength(0);
  });

  test('should return 207 when some tasks are not found', async () => {
    const t1 = await request(app).post('/api/tasks').send({ title: 'Task 1' });

    const res = await request(app)
      .patch('/api/tasks/batch')
      .send({
        ids: [t1.body.data.id, 999],
        update: { status: 'done' },
      });

    expect(res.status).toBe(207);
    expect(res.body.data.updated).toHaveLength(1);
    expect(res.body.data.notFound).toContain(999);
  });

  test('should return 400 when ids is missing', async () => {
    const res = await request(app)
      .patch('/api/tasks/batch')
      .send({ update: { status: 'done' } });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('ids');
  });

  test('should return 400 when ids is empty array', async () => {
    const res = await request(app)
      .patch('/api/tasks/batch')
      .send({ ids: [], update: { status: 'done' } });

    expect(res.status).toBe(400);
  });

  test('should return 400 when update is missing', async () => {
    const res = await request(app)
      .patch('/api/tasks/batch')
      .send({ ids: [1, 2] });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('update');
  });

  test('should report errors for invalid updates', async () => {
    const t1 = await request(app).post('/api/tasks').send({ title: 'Task 1' });

    const res = await request(app)
      .patch('/api/tasks/batch')
      .send({
        ids: [t1.body.data.id],
        update: { status: 'invalid-status' },
      });

    // Should have errors
    expect(res.status).toBe(207);
    expect(res.body.data.errors).toHaveLength(1);
  });
});

describe('POST /api/tasks/search', () => {
  test('should find tasks by title keyword', async () => {
    await request(app).post('/api/tasks').send({ title: 'Fix login bug' });
    await request(app).post('/api/tasks').send({ title: 'Add new feature' });
    await request(app).post('/api/tasks').send({ title: 'Fix payment issue' });

    const res = await request(app)
      .post('/api/tasks/search')
      .send({ keyword: 'fix' });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.count).toBe(2);
  });

  test('should find tasks by description keyword', async () => {
    await request(app).post('/api/tasks')
      .send({ title: 'Task A', description: 'This is urgent' });
    await request(app).post('/api/tasks')
      .send({ title: 'Task B', description: 'Not important' });

    const res = await request(app)
      .post('/api/tasks/search')
      .send({ keyword: 'urgent' });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toBe('Task A');
  });

  test('should be case-insensitive', async () => {
    await request(app).post('/api/tasks').send({ title: 'Deploy PRODUCTION' });

    const res = await request(app)
      .post('/api/tasks/search')
      .send({ keyword: 'production' });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  test('should return empty array when no match', async () => {
    await request(app).post('/api/tasks').send({ title: 'Unrelated' });

    const res = await request(app)
      .post('/api/tasks/search')
      .send({ keyword: 'xyznotfound' });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
    expect(res.body.count).toBe(0);
  });

  test('should return 400 when keyword is missing', async () => {
    const res = await request(app)
      .post('/api/tasks/search')
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('keyword');
  });

  test('should return 400 when keyword is empty string', async () => {
    const res = await request(app)
      .post('/api/tasks/search')
      .send({ keyword: '   ' });

    expect(res.status).toBe(400);
  });
});

describe('GET /api/tasks/stats/summary', () => {
  test('should return correct statistics', async () => {
    await request(app).post('/api/tasks').send({ title: 'T1', status: 'pending', priority: 'high' });
    await request(app).post('/api/tasks').send({ title: 'T2', status: 'done', priority: 'low' });
    await request(app).post('/api/tasks').send({ title: 'T3', status: 'done', priority: 'high' });
    await request(app).post('/api/tasks').send({ title: 'T4', status: 'in-progress', priority: 'medium' });

    const res = await request(app).get('/api/tasks/stats/summary');
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(4);
    expect(res.body.data.byStatus.pending).toBe(1);
    expect(res.body.data.byStatus.done).toBe(2);
    expect(res.body.data.byStatus['in-progress']).toBe(1);
    expect(res.body.data.byPriority.high).toBe(2);
    expect(res.body.data.byPriority.medium).toBe(1);
    expect(res.body.data.byPriority.low).toBe(1);
  });

  test('should return zeros when no tasks exist', async () => {
    const res = await request(app).get('/api/tasks/stats/summary');
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(0);
    expect(res.body.data.byStatus.pending).toBe(0);
  });
});

describe('Edge cases - Tasks', () => {
  test('should trim whitespace from title', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: '  Trimmed Title  ' });

    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('Trimmed Title');
  });

  test('should handle numeric string id in GET', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Test' });
    const id = createRes.body.data.id;

    const res = await request(app).get(`/api/tasks/${id}`);
    expect(res.status).toBe(200);
  });

  test('should handle concurrent creates', async () => {
    const promises = Array.from({ length: 10 }, (_, i) =>
      request(app).post('/api/tasks').send({ title: `Concurrent ${i}` })
    );

    const results = await Promise.all(promises);
    const ids = results.map(r => r.body.data.id);
    const uniqueIds = new Set(ids);

    expect(uniqueIds.size).toBe(10); // all unique IDs
  });

  test('should preserve other fields on partial update', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Original', priority: 'high', status: 'pending' });
    const id = createRes.body.data.id;

    const res = await request(app)
      .put(`/api/tasks/${id}`)
      .send({ status: 'done' });

    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Original'); // preserved
    expect(res.body.data.priority).toBe('high');   // preserved
    expect(res.body.data.status).toBe('done');     // updated
  });

  test('should reject empty string title on update', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Test' });
    const id = createRes.body.data.id;

    const res = await request(app)
      .put(`/api/tasks/${id}`)
      .send({ title: '' });

    expect(res.status).toBe(400);
  });

  test('should handle JSON parse errors gracefully', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .set('Content-Type', 'application/json')
      .send('{ invalid json }');

    expect(res.status).toBe(400);
  });
});
