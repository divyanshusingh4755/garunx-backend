import type { Request, Response, NextFunction } from "express";
import { defaultHomepage } from "../config/homepage-content.js";
import { Homepage, HomepageEnquiry } from "../models/homepage.model.js";
import { validateHomepage, withHomepageAdditions } from "../utils/homepage-validation.js";

const HOMEPAGE_ID = "public-homepage";

export async function getHomepage(_req: Request, res: Response, next: NextFunction) {
  try {
    const page = await Homepage.findById(HOMEPAGE_ID).select("content").lean();
    res.set("Cache-Control", "no-cache");
    res.json({
      success: true,
      data: page?.content ? withHomepageAdditions(page.content) : defaultHomepage,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateHomepage(req: Request, res: Response, next: NextFunction) {
  let content;
  try {
    content = validateHomepage(req.body?.content);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Invalid homepage content",
    });
  }
  try {
    const page = await Homepage.findOneAndUpdate(
      { _id: HOMEPAGE_ID },
      { $set: { content, updatedBy: req.user!.userId } },
      { upsert: true, new: true, runValidators: true },
    );
    return res.json({ success: true, data: page!.content });
  } catch (error) {
    next(error);
  }
}

export async function createHomepageEnquiry(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, phone, email, details, firstName, lastName, message } = req.body;
    const enquiry = await HomepageEnquiry.create(
      typeof firstName === "string"
        ? {
            name: `${firstName} ${lastName}`,
            firstName,
            lastName,
            phone: "",
            email,
            details: message,
          }
        : { name, phone, email: email || "", details },
    );
    res.status(201).json({ success: true, data: { id: enquiry.id } });
  } catch (error) {
    next(error);
  }
}

export async function getHomepageEnquiries(req: Request, res: Response, next: NextFunction) {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    const filter = {};
    const [data, total] = await Promise.all([
      HomepageEnquiry.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      HomepageEnquiry.countDocuments(filter),
    ]);
    res.set("Cache-Control", "no-store");
    res.json({
      success: true,
      data,
      total,
      currentPage: page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    next(error);
  }
}
