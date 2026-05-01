/**
 * In-memory Project Store
 * Projects group tasks together and have owners (users).
 */
class ProjectStore {
  constructor() {
    this.projects = new Map();
    this.nextId = 1;
  }

  getAll(filters = {}) {
    let projects = Array.from(this.projects.values());

    if (filters.ownerId) {
      projects = projects.filter(p => p.ownerId === Number(filters.ownerId));
    }
    if (filters.status) {
      projects = projects.filter(p => p.status === filters.status);
    }

    return projects;
  }

  getById(id) {
    return this.projects.get(Number(id)) || null;
  }

  create(data) {
    if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
      throw new Error('Project name is required and must be a non-empty string');
    }

    if (data.ownerId !== undefined && typeof data.ownerId !== 'number') {
      throw new Error('ownerId must be a number');
    }

    const project = {
      id: this.nextId++,
      name: data.name.trim(),
      description: data.description || '',
      status: data.status || 'active',
      ownerId: data.ownerId || null,
      taskIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (!['active', 'archived', 'completed'].includes(project.status)) {
      throw new Error('Status must be one of: active, archived, completed');
    }

    this.projects.set(project.id, project);
    return project;
  }

  update(id, data) {
    const project = this.projects.get(Number(id));
    if (!project) return null;

    if (data.name !== undefined) {
      if (typeof data.name !== 'string' || data.name.trim() === '') {
        throw new Error('Project name must be a non-empty string');
      }
      project.name = data.name.trim();
    }
    if (data.description !== undefined) {
      project.description = data.description;
    }
    if (data.status !== undefined) {
      if (!['active', 'archived', 'completed'].includes(data.status)) {
        throw new Error('Status must be one of: active, archived, completed');
      }
      project.status = data.status;
    }
    if (data.ownerId !== undefined) {
      project.ownerId = data.ownerId;
    }

    project.updatedAt = new Date().toISOString();
    this.projects.set(project.id, project);
    return project;
  }

  addTask(projectId, taskId) {
    const project = this.projects.get(Number(projectId));
    if (!project) return null;

    if (!project.taskIds.includes(Number(taskId))) {
      project.taskIds.push(Number(taskId));
      project.updatedAt = new Date().toISOString();
    }
    return project;
  }

  removeTask(projectId, taskId) {
    const project = this.projects.get(Number(projectId));
    if (!project) return null;

    const idx = project.taskIds.indexOf(Number(taskId));
    if (idx === -1) return null;

    project.taskIds.splice(idx, 1);
    project.updatedAt = new Date().toISOString();
    return project;
  }

  delete(id) {
    const project = this.projects.get(Number(id));
    if (!project) return false;
    this.projects.delete(Number(id));
    return true;
  }

  clear() {
    this.projects.clear();
    this.nextId = 1;
  }
}

const store = new ProjectStore();
module.exports = store;
