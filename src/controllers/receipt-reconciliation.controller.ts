import type { RequestHandler } from 'express';
import { validated } from '../middlewares/validate.js';
import { receiptIdParams, receiptFilters } from '../validations/receipts.validation.js';
import {
  receiptSyncCheckInput,
  receiptSyncResolveInput,
} from '../validations/receipt-reconciliation.validation.js';
import {
  checkReceiptSync,
  resolveReceiptSync,
} from '../services/receipt-reconciliation.service.js';
import { receiptSyncTargets } from '../services/receipts.service.js';

export const targets: RequestHandler = async (_req, res) => {
  res.json(await receiptSyncTargets(validated(res, receiptFilters, 'query')));
};
export const check: RequestHandler = async (req, res) => {
  const { id } = validated(res, receiptIdParams, 'params');
  const { version } = validated(res, receiptSyncCheckInput);
  res.json(await checkReceiptSync({ id, version, actorId: req.actor.id }));
};
export const resolve: RequestHandler = async (req, res) => {
  const { id } = validated(res, receiptIdParams, 'params');
  const input = validated(res, receiptSyncResolveInput);
  res.json(
    await resolveReceiptSync(
      { id, version: input.version, actorId: req.actor.id },
      input.syncVersion,
      input.action,
    ),
  );
};
