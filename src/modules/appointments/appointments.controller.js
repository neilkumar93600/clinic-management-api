import * as appointmentsService from './appointments.service.js';

export async function create(req, res) {
  res.status(201).json({ data: await appointmentsService.create(req.user.id, req.valid.body) });
}

export async function list(req, res) {
  const { page, limit } = req.valid.query;
  res.json({ data: await appointmentsService.list(req.user, req.valid.query), page, limit });
}

export async function updateStatus(req, res) {
  const { params, body } = req.valid;
  res.json({ data: await appointmentsService.updateStatus(req.user.id, params.id, body.status) });
}
