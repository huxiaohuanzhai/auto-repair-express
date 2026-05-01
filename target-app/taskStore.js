/**
 * In-memory Task Store
 * Simulates a database for our testbed application.
 */
class TaskStore {
  constructor() {
    this.tasks = new Map();
    this.nextId = 1;
  }

  getAll(filters = {}) {
    let tasks = Array.from(this.tasks.values());

    if (filters.status) {
      tasks = tasks.filter(t => t.status === filters.status);
    }
    if (filters.priority) {
      tasks = tasks.filter(t => t.priority === filters.priority);
    }

    return tasks;
  }

  getById(id) {
    return this.tasks.get(Number(id)) || null;
  }

  create(data) {
    if (!data.title || typeof data.title !== 'string' || data.title.trim() === '') {
      throw new Error('Title is required and must be a non-empty string');
    }

    const task = {
      id: this.nextId++,
      title: data.title.trim(),
      description: data.description || '',
      status: data.status || 'pending',
      priority: data.priority || 'medium',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (!['pending', 'in-progress', 'done'].includes(task.status)) {
      throw new Error('Status must be one of: pending, in-progress, done');
    }
    if (!['low', 'medium', 'high'].includes(task.priority)) {
      throw new Error('Priority must be one of: low, medium, high');
    }

    this.tasks.set(task.id, task);
    return task;
  }

  update(id, data) {
    const task = this.tasks.get(Number(id));
    if (!task) return null;

    if (data.title !== undefined) {
      if (typeof data.title !== 'string' || data.title.trim() === '') {
        throw new Error('Title must be a non-empty string');
      }
      task.title = data.title.trim();
    }
    if (data.description !== undefined) {
      task.description = data.description;
    }
    if (data.status !== undefined) {
      if (!['pending', 'in-progress', 'done'].includes(data.status)) {
        throw new Error('Status must be one of: pending, in-progress, done');
      }
      task.status = data.status;
    }
    if (data.priority !== undefined) {
      if (!['low', 'medium', 'high'].includes(data.priority)) {
        throw new Error('Priority must be one of: low, medium, high');
      }
      task.priority = data.priority;
    }

    task.updatedAt = new Date().toISOString();
    this.tasks.set(task.id, task);
    return task;
  }

  delete(id) {
    const task = this.tasks.get(Number(id));
    if (!task) return false;
    this.tasks.delete(Number(id));
    return true;
  }

  clear() {
    this.tasks.clear();
    this.nextId = 1;
  }
}

// Singleton instance
const store = new TaskStore();
module.exports = store;
