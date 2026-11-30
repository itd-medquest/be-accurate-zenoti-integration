import type { RequestHandler } from 'express';
import { validated } from '../middlewares/validate.js';
import {
  invoiceSyncCheckInput,
  invoiceSyncResolveInput,
} from '../validations/invoice-reconciliation.validation.js';
import { checkInvoice, resolveInvoice } from '../services/invoice-reconciliation.service.js';

export const check: RequestHandler = async (req, res) => {
  const input = validated(res, invoiceSyncCheckInput);
  res.json(
    await checkInvoice({
      batchId: String(req.params.id),
      rowId: String(req.params.rowId),
      version: input.version,
      actorId: req.actor.id,
    }),
  );
};

export const resolve: RequestHandler = async (req, res) => {
  const input = validated(res, invoiceSyncResolveInput);
  res.json(
    await resolveInvoice(
      {
        batchId: String(req.params.id),
        rowId: String(req.params.rowId),
        version: input.version,
        actorId: req.actor.id,
      },
      input.syncVersion,
      input.action,
    ),
  );
};
