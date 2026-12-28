import * as notesService from './notes.service.js';

export async function create(req, res) {
  const { params, body } = req.valid;
  res.status(201).json({ data: await notesService.create(req.user.id, params.id, body.note) });
}

export async function list(req, res) {
  res.json({ data: await notesService.list(req.user, req.valid.params.id) });
}
