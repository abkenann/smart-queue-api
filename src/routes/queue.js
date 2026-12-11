const express = require('express');
const repo = require('../queueRepository');

const router = express.Router();

const parseId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.post('/', wrap(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 100) {
    return res.status(400).json({ error: 'name is required (1-100 characters)' });
  }
  const customer = await repo.addCustomer(name);
  const withPosition = await repo.getById(customer.id);
  res.status(201).json(withPosition);
}));

router.get('/', wrap(async (req, res) => {
  res.json(await repo.getWaiting());
}));

router.post('/next', wrap(async (req, res) => {
  const customer = await repo.callNext();
  if (!customer) return res.status(404).json({ error: 'Queue is empty' });
  res.json(customer);
}));

router.get('/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  const customer = await repo.getById(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  res.json(customer);
}));

router.post('/:id/complete', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  const result = await repo.complete(id);
  if (result === null) return res.status(404).json({ error: 'Customer not found' });
  if (result === false) return res.status(409).json({ error: 'Customer is not being served' });
  res.json(result);
}));

router.delete('/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  const deleted = await repo.remove(id);
  if (!deleted) return res.status(404).json({ error: 'Customer not found' });
  res.status(204).end();
}));

module.exports = router;
