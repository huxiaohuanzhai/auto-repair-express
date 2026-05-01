const request = require('supertest');
const app = require('../app');
const projectStore = require('../projectStore');
const taskStore = require('../taskStore');

const USER_TOKEN = 'valid-token-user';
const ADMIN_TOKEN = 'valid-token-admin';

beforeEach(() => {
  projectStore.clear();
  taskStore.clear();
});

describe('POST /api/projects', () => {
  test('should create a project with valid auth', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'My Project', description: 'A test project' });

    expect(res.status).toBe(201);
    expect(res.body.data).toHaveProperty('id');
    expect(res.body.data.name).toBe('My Project');
    expect(res.body.data.status).toBe('active');
    expect(res.body.data.ownerId).toBe(1); // from token
  });

  test('should return 401 without auth header', async () => {
    const res = await request(app)
      .post('/api/projects')
      .send({ name: 'No Auth' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Authorization');
  });

  test('should return 401 with invalid token', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', 'Bearer fake-token-123')
      .send({ name: 'Bad Token' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Invalid');
  });

  test('should return 401 with malformed auth header', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', 'NotBearer token')
      .send({ name: 'Bad Format' });

    expect(res.status).toBe(401);
  });

  test('should return 400 when name is missing', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ description: 'No name' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('should return 400 for invalid status', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Test', status: 'invalid' });

    expect(res.status).toBe(400);
  });
});

describe('GET /api/projects', () => {
  test('should return empty array initially', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.count).toBe(0);
  });

  test('should return all projects', async () => {
    await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project 1' });
    await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project 2' });

    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.count).toBe(2);
  });

  test('should filter projects by status', async () => {
    await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Active', status: 'active' });
    await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Archived', status: 'archived' });

    const res = await request(app).get('/api/projects?status=archived');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].name).toBe('Archived');
  });
});

describe('GET /api/projects/:id', () => {
  test('should return a project with resolved tasks', async () => {
    // Create a task first
    const taskRes = await request(app).post('/api/tasks').send({ title: 'Task A' });
    const taskId = taskRes.body.data.id;

    // Create a project
    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project X' });
    const projectId = projRes.body.data.id;

    // Add task to project
    await request(app).post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ taskId });

    // Get project
    const res = await request(app).get(`/api/projects/${projectId}`);
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Project X');
    expect(res.body.data.tasks).toHaveLength(1);
    expect(res.body.data.tasks[0].title).toBe('Task A');
  });

  test('should return 404 for non-existent project', async () => {
    const res = await request(app).get('/api/projects/999');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Project not found');
  });
});

describe('PUT /api/projects/:id', () => {
  test('should update a project', async () => {
    const createRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Original' });
    const id = createRes.body.data.id;

    const res = await request(app).put(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Updated', status: 'completed' });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Updated');
    expect(res.body.data.status).toBe('completed');
  });

  test('should return 404 for non-existent project', async () => {
    const res = await request(app).put('/api/projects/999')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Nope' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/projects/:id/tasks', () => {
  test('should add a task to a project', async () => {
    const taskRes = await request(app).post('/api/tasks').send({ title: 'Task 1' });
    const taskId = taskRes.body.data.id;

    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project' });
    const projectId = projRes.body.data.id;

    const res = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ taskId });

    expect(res.status).toBe(200);
    expect(res.body.data.taskIds).toContain(taskId);
  });

  test('should return 400 without taskId', async () => {
    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project' });

    const res = await request(app)
      .post(`/api/projects/${projRes.body.data.id}/tasks`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({});

    expect(res.status).toBe(400);
  });

  test('should return 404 for non-existent task', async () => {
    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project' });

    const res = await request(app)
      .post(`/api/projects/${projRes.body.data.id}/tasks`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ taskId: 999 });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  test('should not duplicate task in project', async () => {
    const taskRes = await request(app).post('/api/tasks').send({ title: 'Task 1' });
    const taskId = taskRes.body.data.id;

    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project' });
    const projectId = projRes.body.data.id;

    // Add twice
    await request(app).post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ taskId });
    await request(app).post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ taskId });

    const getRes = await request(app).get(`/api/projects/${projectId}`);
    expect(getRes.body.data.taskIds).toHaveLength(1);
  });
});

describe('DELETE /api/projects/:id/tasks/:taskId', () => {
  test('should remove a task from a project', async () => {
    const taskRes = await request(app).post('/api/tasks').send({ title: 'Task 1' });
    const taskId = taskRes.body.data.id;

    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Project' });
    const projectId = projRes.body.data.id;

    await request(app).post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ taskId });

    const res = await request(app)
      .delete(`/api/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${USER_TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body.data.taskIds).not.toContain(taskId);
  });
});

describe('DELETE /api/projects/:id', () => {
  test('should delete a project with admin token', async () => {
    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ name: 'Delete Me' });
    const id = projRes.body.data.id;

    const res = await request(app).delete(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Project deleted successfully');
  });

  test('should return 403 with user token (not admin)', async () => {
    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'No Delete' });
    const id = projRes.body.data.id;

    const res = await request(app).delete(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${USER_TOKEN}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('Admin');
  });

  test('should return 404 for non-existent project', async () => {
    const res = await request(app).delete('/api/projects/999')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/projects/:id/stats', () => {
  test('should return correct project statistics', async () => {
    // Create tasks
    const t1 = await request(app).post('/api/tasks').send({ title: 'T1', status: 'done' });
    const t2 = await request(app).post('/api/tasks').send({ title: 'T2', status: 'pending' });
    const t3 = await request(app).post('/api/tasks').send({ title: 'T3', status: 'in-progress' });

    // Create project and add tasks
    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Stats Project' });
    const projectId = projRes.body.data.id;

    for (const t of [t1, t2, t3]) {
      await request(app).post(`/api/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${USER_TOKEN}`)
        .send({ taskId: t.body.data.id });
    }

    const res = await request(app).get(`/api/projects/${projectId}/stats`);
    expect(res.status).toBe(200);
    expect(res.body.data.totalTasks).toBe(3);
    expect(res.body.data.completedTasks).toBe(1);
    expect(res.body.data.pendingTasks).toBe(1);
    expect(res.body.data.inProgressTasks).toBe(1);
    expect(res.body.data.progress).toBe(33); // 1/3 = 33%
  });

  test('should return 0 progress for project with no tasks', async () => {
    const projRes = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ name: 'Empty Project' });

    const res = await request(app).get(`/api/projects/${projRes.body.data.id}/stats`);
    expect(res.status).toBe(200);
    expect(res.body.data.totalTasks).toBe(0);
    expect(res.body.data.progress).toBe(0);
  });

  test('should return 404 for non-existent project', async () => {
    const res = await request(app).get('/api/projects/999/stats');
    expect(res.status).toBe(404);
  });
});
