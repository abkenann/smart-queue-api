const express = require('express');
const repo = require('../queueRepository');

const router = express.Router();

const parseId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// Wraps async handlers so errors reach the error middleware
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// POST /api/queue — add a customer
router.post('/', wrap(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 100) {
    return res.status(400).json({ error: 'name is required (1-100 characters)' });
  }
  const customer = await repo.addCustomer(name);
  const withPosition = await repo.getById(customer.id);
  res.status(201).json(withPosition);
}));

// GET /api/queue — list waiting customers
router.get('/', wrap(async (req, res) => {
  res.json(await repo.getWaiting());
}));

// POST /api/queue/next — call the next customer
router.post('/next', wrap(async (req, res) => {
  const customer = await repo.callNext();
  if (!customer) return res.status(404).json({ error: 'Queue is empty' });
  res.json(customer);
}));

// GET /api/queue/:id — customer details + position
router.get('/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  const customer = await repo.getById(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  res.json(customer);
}));

// POST /api/queue/:id/complete — finish serving a customer (extra)
router.post('/:id/complete', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  const result = await repo.complete(id);
  if (result === null) return res.status(404).json({ error: 'Customer not found' });
  if (result === false) return res.status(409).json({ error: 'Customer is not being served' });
  res.json(result);
}));

// DELETE /api/queue/:id — remove a customer
router.delete('/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  const deleted = await repo.remove(id);
  if (!deleted) return res.status(404).json({ error: 'Customer not found' });
  res.status(204).end();
}));

module.exports = router;
