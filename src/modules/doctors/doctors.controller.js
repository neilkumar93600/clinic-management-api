import * as doctorsService from './doctors.service.js';

export async function search(req, res) {
  const { page, limit } = req.valid.query;
  res.json({ data: await doctorsService.search(req.valid.query), page, limit });
}
