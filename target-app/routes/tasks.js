const express = require('express');
const router = express.Router();
const taskStore = require('../taskStore');
const { validateTaskInput } = require('../middleware/validate');

// GET /api/tasks - List all tasks (with optional filters)
router.get('/', (req, res) => {
  const filters = {};
  if (req.query.status) filters.status = req.query.status;
  if (req.query.priority) filters.priority = req.query.priority;

  const tasks = taskStore.getAll(filters);
  res.status(200).json({ data: tasks, count: tasks.length });
});

// GET /api/tasks/:id - Get a single task
router.get('/:id', (req, res) => {
  const task = taskStore.getById(req.params.id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  res.status(200).json({ data: task });
});

// POST /api/tasks - Create a new task
router.post('/', validateTaskInput, (req, res) => {
  try {
    const task = taskStore.create(req.body);
    res.status(201).json({ data: task });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/tasks/:id - Update a task
router.put('/:id', (req, res) => {
  try {
    const task = taskStore.update(req.params.id, req.body);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    res.status(200).json({ data: task });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/tasks/:id - Delete a task
router.delete('/:id', (req, res) => {
  const deleted = taskStore.delete(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Task not found' });
  }
  res.status(200).json({ message: 'Task deleted successfully' });
});

// PATCH /api/tasks/batch - Batch update tasks (e.g., mark all as done)
router.patch('/batch', (req, res) => {
  const { ids, update } = req.body;

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'ids must be a non-empty array' });
  }
  if (!update || typeof update !== 'object') {
    return res.status(400).json({ error: 'update must be an object' });
  }

  const results = { updated: [], notFound: [], errors: [] };

  for (const id of ids) {
    try {
      const task = taskStore.update(id, update);
      if (task) {
        results.updated.push(task);
      } else {
        results.notFound.push(id);
      }
    } catch (err) {
      results.errors.push({ id, error: err.message });
    }
  }

  const statusCode = results.notFound.length > 0 || results.errors.length > 0 ? 207 : 200;
  res.status(statusCode).json({ data: results });
});

// POST /api/tasks/search - Search tasks by title keyword
router.post('/search', (req, res) => {
  const { keyword } = req.body;

  if (!keyword || typeof keyword !== 'string' || keyword.trim() === '') {
    return res.status(400).json({ error: 'keyword is required and must be a non-empty string' });
  }

  const allTasks = taskStore.getAll();
  const matched = allTasks.filter(t =>
    t.title.toLowerCase().includes(keyword.toLowerCase()) ||
    t.description.toLowerCase().includes(keyword.toLowerCase())
  );

  res.status(200).json({ data: matched, count: matched.length });
});

// GET /api/tasks/stats/summary - Get task statistics
router.get('/stats/summary', (req, res) => {
  const allTasks = taskStore.getAll();
  const stats = {
    total: allTasks.length,
    byStatus: {
      pending: allTasks.filter(t => t.status === 'pending').length,
      'in-progress': allTasks.filter(t => t.status === 'in-progress').length,
      done: allTasks.filter(t => t.status === 'done').length,
    },
    byPriority: {
      low: allTasks.filter(t => t.priority === 'low').length,
      medium: allTasks.filter(t => t.priority === 'medium').length,
      high: allTasks.filter(t => t.priority === 'high').length,
    },
  };
  res.status(200).json({ data: stats });
});

module.exports = router;
