const express = require('express');
const router = express.Router();
const projectStore = require('../projectStore');
const taskStore = require('../taskStore');
const { authenticate, requireAdmin } = require('../middleware/auth');

// GET /api/projects - List all projects (with optional filters)
router.get('/', (req, res) => {
  const filters = {};
  if (req.query.ownerId) filters.ownerId = req.query.ownerId;
  if (req.query.status) filters.status = req.query.status;

  const projects = projectStore.getAll(filters);
  res.status(200).json({ data: projects, count: projects.length });
});

// GET /api/projects/:id - Get a single project with its tasks
router.get('/:id', (req, res) => {
  const project = projectStore.getById(req.params.id);
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  // Resolve task details
  const tasks = project.taskIds
    .map(tid => taskStore.getById(tid))
    .filter(t => t !== null);

  res.status(200).json({
    data: {
      ...project,
      tasks,
    },
  });
});

// POST /api/projects - Create a new project (requires auth)
router.post('/', authenticate, (req, res) => {
  try {
    const projectData = {
      ...req.body,
      ownerId: req.body.ownerId || req.user.userId,
    };
    const project = projectStore.create(projectData);
    res.status(201).json({ data: project });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/projects/:id - Update a project (requires auth)
router.put('/:id', authenticate, (req, res) => {
  try {
    const project = projectStore.update(req.params.id, req.body);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.status(200).json({ data: project });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/projects/:id/tasks - Add a task to a project
router.post('/:id/tasks', authenticate, (req, res) => {
  const { taskId } = req.body;

  if (!taskId || typeof taskId !== 'number') {
    return res.status(400).json({ error: 'taskId is required and must be a number' });
  }

  // Verify task exists
  const task = taskStore.getById(taskId);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const project = projectStore.addTask(req.params.id, taskId);
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  res.status(200).json({ data: project });
});

// DELETE /api/projects/:id/tasks/:taskId - Remove a task from a project
router.delete('/:id/tasks/:taskId', authenticate, (req, res) => {
  const project = projectStore.removeTask(req.params.id, Number(req.params.taskId));
  if (!project) {
    return res.status(404).json({ error: 'Project or task association not found' });
  }
  res.status(200).json({ data: project });
});

// DELETE /api/projects/:id - Delete a project (admin only)
router.delete('/:id', authenticate, requireAdmin, (req, res) => {
  const deleted = projectStore.delete(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Project not found' });
  }
  res.status(200).json({ message: 'Project deleted successfully' });
});

// GET /api/projects/:id/stats - Get project statistics
router.get('/:id/stats', (req, res) => {
  const project = projectStore.getById(req.params.id);
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  const tasks = project.taskIds
    .map(tid => taskStore.getById(tid))
    .filter(t => t !== null);

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter(t => t.status === 'done').length;
  const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  res.status(200).json({
    data: {
      projectId: project.id,
      totalTasks,
      completedTasks,
      pendingTasks: tasks.filter(t => t.status === 'pending').length,
      inProgressTasks: tasks.filter(t => t.status === 'in-progress').length,
      progress,
    },
  });
});

module.exports = router;
