import type { NextFunction, Request, Response } from "express";
export declare const requireActiveChatParticipant: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<Response<any, Record<string, any>> | undefined>;
//# sourceMappingURL=chatParticipant.d.ts.map
