const express = require('express');
const router = express.Router();
const userStore = require('../userStore');
const { validateUserInput } = require('../middleware/validate');

// GET /api/users - List all users
router.get('/', (req, res) => {
  const users = userStore.getAll();
  res.status(200).json({ data: users, count: users.length });
});

// GET /api/users/:id - Get a single user
router.get('/:id', (req, res) => {
  const user = userStore.getById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.status(200).json({ data: user });
});

// POST /api/users - Create a new user
router.post('/', validateUserInput, (req, res) => {
  try {
    const user = userStore.create(req.body);
    res.status(201).json({ data: user });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/users/:id - Update a user
router.put('/:id', (req, res) => {
  try {
    const user = userStore.update(req.params.id, req.body);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.status(200).json({ data: user });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/users/:id - Delete a user
router.delete('/:id', (req, res) => {
  const deleted = userStore.delete(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.status(200).json({ message: 'User deleted successfully' });
});

module.exports = router;
