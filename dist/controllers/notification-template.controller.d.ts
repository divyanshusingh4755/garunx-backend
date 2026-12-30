import type { Request, Response } from "express";
export declare const createNotificationTemplate: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getNotificationTemplates: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getNotificationTemplateById: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateNotificationTemplate: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=notification-template.controller.d.ts.map
