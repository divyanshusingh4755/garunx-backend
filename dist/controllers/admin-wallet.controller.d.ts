import type { Request, Response } from "express";
export declare function listAdminWallets(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function exportAdminWalletsCsv(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function getAdminWallet(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function getAdminWalletHistory(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function listAdminTransactions(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function exportAdminTransactionsCsv(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function getAdminTransaction(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=admin-wallet.controller.d.ts.map
