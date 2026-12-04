import { Router } from 'express';
import * as receipts from '../controllers/receipts.controller.js';
import * as receiptSync from '../controllers/receipt-reconciliation.controller.js';
import {
  receiptSyncCheckInput,
  receiptSyncResolveInput,
} from '../validations/receipt-reconciliation.validation.js';
import { removeReceipt } from '../controllers/simulation-deletion.controller.js';
import {
  simulationDeleteInput,
  simulationInvoiceParams,
} from '../validations/simulation-deletion.validation.js';
import { admin, operate } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { companyScopeQuery } from '../validations/companies.validation.js';
import {
  receiptReferenceQuery,
  receiptFilters,
  receiptAccountQuery,
  receiptMappingInput,
  receiptPrepareInput,
  receiptIdParams,
  receiptDraftInput,
  receiptSubmitInput,
  receiptCheckInput,
  receiptReopenInput,
} from '../validations/receipts.validation.js';

export const receiptsRouter = Router();
receiptsRouter.get(
  '/accurate-sync/targets',
  operate,
  validate({ query: receiptFilters }),
  receiptSync.targets,
);
receiptsRouter.post(
  '/:id/accurate-sync',
  operate,
  validate({ params: receiptIdParams, body: receiptSyncCheckInput }),
  receiptSync.check,
);
receiptsRouter.post(
  '/:id/accurate-sync/resolve',
  operate,
  validate({ params: receiptIdParams, body: receiptSyncResolveInput }),
  receiptSync.resolve,
);
receiptsRouter.delete(
  '/simulations/:invoiceId',
  operate,
  validate({ params: simulationInvoiceParams, body: simulationDeleteInput }),
  removeReceipt,
);
receiptsRouter.get(
  '/reference',
  operate,
  validate({ query: receiptReferenceQuery }),
  receipts.reference,
);
receiptsRouter.get('/', operate, validate({ query: receiptFilters }), receipts.overview);
receiptsRouter.get(
  '/configuration',
  operate,
  validate({ query: companyScopeQuery }),
  receipts.configuration,
);
receiptsRouter.get(
  '/accounts',
  operate,
  validate({ query: receiptAccountQuery }),
  receipts.accounts,
);
receiptsRouter.put(
  '/mappings',
  admin,
  validate({ body: receiptMappingInput }),
  receipts.saveMapping,
);
receiptsRouter.post('/drafts', operate, validate({ body: receiptPrepareInput }), receipts.prepare);
receiptsRouter.get('/:id', operate, validate({ params: receiptIdParams }), receipts.detail);
receiptsRouter.post(
  '/:id/check',
  operate,
  validate({ params: receiptIdParams, body: receiptCheckInput }),
  receipts.check,
);
receiptsRouter.post(
  '/:id/reopen',
  operate,
  validate({ params: receiptIdParams, body: receiptReopenInput }),
  receipts.reopen,
);
receiptsRouter.post(
  '/:id/submit',
  operate,
  validate({ params: receiptIdParams, body: receiptSubmitInput }),
  receipts.submit,
);
receiptsRouter.put(
  '/:id',
  operate,
  validate({ params: receiptIdParams, body: receiptDraftInput }),
  receipts.saveDraft,
);
