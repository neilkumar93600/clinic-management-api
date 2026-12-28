import * as patientsService from './patients.service.js';

export async function getMine(req, res) {
  res.json({ data: await patientsService.getProfile(req.user.id) });
}

export async function updateMine(req, res) {
  res.json({ data: await patientsService.updateProfile(req.user.id, req.valid.body) });
}

export async function getOne(req, res) {
  await patientsService.assertCanAccessPatient(req.user, req.valid.params.id);
  res.json({ data: await patientsService.getProfile(req.valid.params.id) });
}
