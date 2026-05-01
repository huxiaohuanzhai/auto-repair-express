/**
 * In-memory User Store
 */
class UserStore {
  constructor() {
    this.users = new Map();
    this.nextId = 1;
  }

  getAll() {
    return Array.from(this.users.values());
  }

  getById(id) {
    return this.users.get(Number(id)) || null;
  }

  getByEmail(email) {
    return Array.from(this.users.values()).find(u => u.email === email) || null;
  }

  create(data) {
    if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
      throw new Error('Name is required and must be a non-empty string');
    }
    if (!data.email || typeof data.email !== 'string') {
      throw new Error('Email is required');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(data.email)) {
      throw new Error('Invalid email format');
    }

    if (this.getByEmail(data.email)) {
      throw new Error('Email already exists');
    }

    const user = {
      id: this.nextId++,
      name: data.name.trim(),
      email: data.email.toLowerCase().trim(),
      role: data.role || 'user',
      createdAt: new Date().toISOString(),
    };

    if (!['user', 'admin'].includes(user.role)) {
      throw new Error('Role must be one of: user, admin');
    }

    this.users.set(user.id, user);
    return user;
  }

  update(id, data) {
    const user = this.users.get(Number(id));
    if (!user) return null;

    if (data.name !== undefined) {
      if (typeof data.name !== 'string' || data.name.trim() === '') {
        throw new Error('Name must be a non-empty string');
      }
      user.name = data.name.trim();
    }
    if (data.email !== undefined) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(data.email)) {
        throw new Error('Invalid email format');
      }
      const existing = this.getByEmail(data.email);
      if (existing && existing.id !== user.id) {
        throw new Error('Email already exists');
      }
      user.email = data.email.toLowerCase().trim();
    }
    if (data.role !== undefined) {
      if (!['user', 'admin'].includes(data.role)) {
        throw new Error('Role must be one of: user, admin');
      }
      user.role = data.role;
    }

    this.users.set(user.id, user);
    return user;
  }

  delete(id) {
    const task = this.users.get(Number(id));
    if (!task) return false;
    this.users.delete(Number(id));
    return true;
  }

  clear() {
    this.users.clear();
    this.nextId = 1;
  }
}

const store = new UserStore();
module.exports = store;
