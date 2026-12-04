import type { RequestHandler } from 'express';
import { validated } from '../middlewares/validate.js';
import {
  importSimulationDeleteInput,
  simulationDeleteInput,
  simulationInvoiceParams,
} from '../validations/simulation-deletion.validation.js';
import { rowParamsSchema } from '../validations/params.validation.js';
import {
  deleteImportSimulation,
  deleteSimulation,
} from '../services/simulation-deletion.service.js';

export const removeReceipt: RequestHandler = async (req, res) => {
  const { invoiceId } = validated(res, simulationInvoiceParams, 'params');
  const { token } = validated(res, simulationDeleteInput);
  res.json(await deleteSimulation({ invoiceId, token, actorId: req.actor.id }));
};
export const removeInvoice: RequestHandler = async (req, res) => {
  const { id, rowId } = validated(res, rowParamsSchema, 'params');
  const { token, version } = validated(res, importSimulationDeleteInput);
  res.json(await deleteImportSimulation(id, rowId, version, token, req.actor.id));
};
