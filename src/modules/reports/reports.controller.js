import { env } from '../../config/env.js';
import { assertCanAccessPatient } from '../patients/patients.service.js';
import * as reportsService from './reports.service.js';

export async function upload(req, res) {
  res.status(201).json({ data: await reportsService.upload(req.user.id, req.valid.body.title, req.file) });
}

export async function listMine(req, res) {
  const { page, limit } = req.valid.query;
  res.json({ data: await reportsService.list(req.user.id, req.valid.query), page, limit });
}

export async function listForPatient(req, res) {
  const { params, query } = req.valid;
  await assertCanAccessPatient(req.user, params.id);
  res.json({ data: await reportsService.list(params.id, query), page: query.page, limit: query.limit });
}

export async function download(req, res) {
  const report = await reportsService.getForDownload(req.user, req.valid.params.id);
  res.download(report.storedName, report.fileName, {
    root: env.STORAGE_DIR,
    headers: { 'Content-Type': report.mimeType },
    cacheControl: false, // keep the no-store header set in app.js
  });
}

export async function remove(req, res) {
  await reportsService.remove(req.user.id, req.valid.params.id);
  res.status(204).end();
}
