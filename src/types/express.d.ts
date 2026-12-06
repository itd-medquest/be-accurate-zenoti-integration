import type { WorkspaceGrant } from '../config/access.js';
export type Actor = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  access?: WorkspaceGrant[];
  accessVersion?: number;
};

declare global {
  namespace Express {
    interface Request {
      actor: Actor;
    }
  }
}
