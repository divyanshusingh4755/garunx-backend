import { Types, type QueryFilter } from "mongoose";
import { Booking } from "../models/booking.model.js";
import { FamilyResearchRequest, type IFamilyResearchRequest, type FamilyResearchRequestStatus, type FamilyResearchPaymentStatus } from "../models/family-research-request.model.js";
import { Role } from "../types/rbac.js";
import { HttpError } from "../utils/httpError.js";
import { resolveCustomerFamilyTreeAccess } from "./resolve-customer-family-tree-access.service.js";
import { FamilyMember } from "../models/family-member.model.js";

export interface FamilyResearchQueryParams {
    page?: number;
    limit?: number;
    status?: FamilyResearchRequestStatus | "ALL";
    paymentStatus?: FamilyResearchPaymentStatus | "ALL";
    bookingId?: string;
    customerId?: string;
    treeOwnerId?: string;
}

interface ResearchActor {
    actorId: string;
    actorRole: string;
}

export class FamilyResearchQueryService {
    private static async sanitizeResearchResponse<
        T extends {
            customerId: unknown;
            treeOwnerId: unknown;
            relatedToMemberId?: unknown;
            resultMemberId?: unknown;
            description?: unknown;
            relationshipToMember?: unknown;
            cancellationReason?: unknown;
        },
    >(
        request: T,
        accessCache: Map<string, string | null>,
    ) {

        const customerId = String(request.customerId);
        const treeOwnerId = String(request.treeOwnerId);
        let authorizedOwnerId = accessCache.get(customerId);

        if (authorizedOwnerId === undefined) {
            try {
                const access = await resolveCustomerFamilyTreeAccess(customerId);
                authorizedOwnerId = access.hasFamilyTree && access.type !== "NONE" ? access.ownerId : null;
            } catch (error: unknown) {
                // Fail closed if family tree access cannot be verified.
                authorizedOwnerId = null;
            }

            accessCache.set(customerId, authorizedOwnerId);
        }

        const hasFamilyTreeAccess = authorizedOwnerId === treeOwnerId;
        if (!hasFamilyTreeAccess) {
            return {
                ...request,
                relatedToMemberId: null,
                resultMemberId: null,
                description: null,
                relationshipToMember: null,
                cancellationReason: null,
                hasFamilyTreeAccess: false,
            };
        }

        return {
            ...request,
            hasFamilyTreeAccess: true,
        };
    }

    private static async populateAuthorizedMembers<
        T extends {
            treeOwnerId: unknown;
            relatedToMemberId?: unknown;
            resultMemberId?: unknown;
            hasFamilyTreeAccess: boolean;
        },
    >(
        request: T,
    ) {

        if (!request.hasFamilyTreeAccess) {
            return request;
        }

        const treeOwnerId = String(request.treeOwnerId);
        const memberIds = [request.relatedToMemberId, request.resultMemberId]
            .filter((id) => id != null)
            .map((id) => String(id))
            .filter((id) => Types.ObjectId.isValid(id));

        const members = await FamilyMember.find({
            _id: { $in: memberIds, },
            ownerId: new Types.ObjectId(treeOwnerId),
            isDeleted: false,
        })
            .select("_id fullName relation gender isDeleted")
            .lean();

        const memberMap = new Map(members.map((member) => [member._id.toString(), member]));

        return {
            ...request,
            relatedToMemberId: request.relatedToMemberId ? memberMap.get(String(request.relatedToMemberId)) ?? null : null,
            resultMemberId: request.resultMemberId ? memberMap.get(String(request.resultMemberId)) ?? null : null,
        };
    }

    // Customer and coordinator response fields
    private static readonly CUSTOMER_FIELDS = [
        "_id",
        "treeOwnerId",
        "customerId",
        "createdBy",
        "bookingId",
        "relatedToMemberId",
        "relationshipToMember",
        "description",
        "status",
        "amount",
        "currency",
        "payment.status",
        "payment.provider",
        "payment.orderId",
        "payment.paymentMethod",
        "refund.walletTransactionId",
        "payment.paidAt",
        "refund.amount",
        "refund.status",
        "refund.refundedAt",
        "resultMemberId",
        "completedAt",
        "cancelledAt",
        "cancellationReason",
        "createdAt",
        "updatedAt",
    ].join(" ");

    // Admin response fields
    private static readonly ADMIN_FIELDS = [
        this.CUSTOMER_FIELDS,
        "payment.providerPaymentId",
        "refund.refundId",
        "refund.reason",
        "refund.initiatedBy",
        "refund.initiatedAt",
        "refund.failureReason",
        "refund.processedBy",
        "refund.walletTransactionId",
        "completedBy",
        "cancelledBy",
    ].join(" ");

    // Validate ObjectId
    private static toObjectId(value: string, field: string): Types.ObjectId {
        if (!Types.ObjectId.isValid(value)) {
            throw new HttpError(400, `Invalid ${field}`);
        }

        return new Types.ObjectId(value);
    }

    // Resolve pagination
    private static getPagination(params: FamilyResearchQueryParams) {
        const page = params.page ?? 1;
        const limit = params.limit ?? 20;

        if (!Number.isSafeInteger(page) || page < 1) {
            throw new HttpError(400, "Invalid page number");
        }

        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
            throw new HttpError(400, "Limit must be between 1 and 100");
        }

        const skip = (page - 1) * limit;

        if (!Number.isSafeInteger(skip)) {
            throw new HttpError(400, "Invalid pagination offset");
        }

        return {
            page,
            limit,
            skip,
        };
    }

    // Build common filters
    private static buildFilters(params: FamilyResearchQueryParams): QueryFilter<IFamilyResearchRequest> {
        const filter: QueryFilter<IFamilyResearchRequest> = {};

        if (params.status && params.status !== "ALL") {
            filter.status = params.status;
        }

        if (params.paymentStatus && params.paymentStatus !== "ALL") {
            filter["payment.status"] = params.paymentStatus;
        }

        if (params.bookingId) {
            filter.bookingId = this.toObjectId(params.bookingId, "booking ID");
        }

        if (params.customerId) {
            filter.customerId = this.toObjectId(params.customerId, "customer ID");
        }

        if (params.treeOwnerId) {
            filter.treeOwnerId = this.toObjectId(params.treeOwnerId, "tree owner ID");
        }

        return filter;
    }

    // Resolve user/coordinator read access
    private static async resolveReadAccess(actor: ResearchActor): Promise<QueryFilter<IFamilyResearchRequest>> {
        const actorObjectId = this.toObjectId(actor.actorId, "actor ID");

        // USER: only own research requests.
        if (actor.actorRole === Role.USER) {
            return {
                customerId: actorObjectId,
            };
        }

        // COORDINATOR: only requests associated with currently authorized bookings.

        if (actor.actorRole === Role.COORDINATOR) {
            const bookings = await Booking.find({
                isDeleted: false,
                status: "IN_PROGRESS",
                "assignment.status": "ACCEPTED",
                "assignment.assignedCoordinatorId": actorObjectId
            })
                .select("_id userId")
                .lean();

            const bookingConditions = bookings.flatMap((booking) =>
                booking.userId
                    ? [{ bookingId: booking._id, customerId: booking.userId }]
                    : [],
            );

            if (bookingConditions.length === 0) {
                return {
                    _id: { $in: [] },
                };
            }

            return {
                $or: bookingConditions,
            };
        }

        throw new HttpError(403, "Not authorized to view research requests");
    }

    // Execute paginated query

    private static async listRequests(filter: QueryFilter<IFamilyResearchRequest>, params: FamilyResearchQueryParams, isAdmin: boolean) {
        const { page, limit, skip, } = this.getPagination(params);
        const projection = isAdmin ? this.ADMIN_FIELDS : this.CUSTOMER_FIELDS;
        const requestQuery = FamilyResearchRequest.find(filter)
            .select(projection)
            .sort({ createdAt: -1, _id: -1, })
            .skip(skip)
            .limit(limit);

        // Admin retains existing administrative access.
        if (isAdmin) {
            requestQuery
                .populate("relatedToMemberId", "_id fullName relation gender isDeleted")
                .populate("resultMemberId", "_id fullName relation gender isDeleted")
                .populate("customerId", "_id fullName email phoneNumber")
                .populate("createdBy", "_id fullName role")
                .populate("treeOwnerId", "_id fullName");
        }

        const [requests, totalRequests] =
            await Promise.all([
                requestQuery.lean(),

                FamilyResearchRequest.countDocuments(
                    filter,
                ),
            ]);

        const accessCache =
            new Map<string, string | null>();

        const responseRequests = [];

        for (const request of requests) {

            const response = {
                ...request,

                requestId: request._id,
            };

            if (isAdmin) {

                responseRequests.push(response);

                continue;
            }

            const sanitized =
                await this.sanitizeResearchResponse(
                    response,
                    accessCache,
                );

            const populated =
                await this.populateAuthorizedMembers(
                    sanitized,
                );

            responseRequests.push(populated);
        }

        const totalPages =
            Math.ceil(totalRequests / limit);

        return {
            requests: responseRequests,

            pagination: {
                currentPage: page,

                totalPages,

                totalRequests,

                limit,

                hasNextPage: page < totalPages,

                hasPreviousPage: page > 1,
            },
        };
    }

    // Execute request detail query
    private static async findRequest(filter: QueryFilter<IFamilyResearchRequest>, isAdmin: boolean) {
        const projection = isAdmin ? `${this.ADMIN_FIELDS} +adminNotes` : this.CUSTOMER_FIELDS;
        const requestQuery = FamilyResearchRequest.findOne(filter).select(projection);

        if (isAdmin) {
            requestQuery
                .populate("relatedToMemberId", "_id fullName relation gender isDeleted")
                .populate("resultMemberId", "_id fullName relation gender isDeleted")
                .populate("customerId", "_id fullName email phoneNumber")
                .populate("createdBy", "_id fullName role")
                .populate("treeOwnerId", "_id fullName")
                .populate("completedBy", "_id fullName")
                .populate("cancelledBy", "_id fullName");
        }

        const request = await requestQuery.lean();
        if (!request) {
            throw new HttpError(404, "Research request not found");
        }

        const response = { ...request, requestId: request._id, };
        if (isAdmin) {
            return response;
        }

        const sanitized = await this.sanitizeResearchResponse(response, new Map<string, string | null>());
        return this.populateAuthorizedMembers(sanitized);
    }

    // USER / COORDINATOR Get authorized research requests
    static async getMyRequests(actor: ResearchActor, params: FamilyResearchQueryParams) {
        const accessFilter = await this.resolveReadAccess(actor);
        const queryFilter = this.buildFilters({
            ...(params.status !== undefined ? { status: params.status } : {}),
            ...(params.paymentStatus !== undefined
                ? { paymentStatus: params.paymentStatus }
                : {}),
            ...(params.bookingId !== undefined
                ? { bookingId: params.bookingId }
                : {}),
        });

        return this.listRequests(
            {
                $and: [
                    accessFilter,
                    queryFilter,
                ],
            },
            params,
            false,
        );
    }

    // USER / COORDINATOR Get authorized request details
    static async getMyRequestById(actor: ResearchActor, requestId: string) {
        const requestObjectId = this.toObjectId(requestId, "research request ID");
        const accessFilter = await this.resolveReadAccess(actor);
        return this.findRequest(
            {
                $and: [
                    { _id: requestObjectId },
                    accessFilter,
                ],
            },
            false,
        );
    }

    // ADMIN Get all research requests

    static async getAdminRequests(params: FamilyResearchQueryParams) {
        const filter = this.buildFilters(params);
        return this.listRequests(filter, params, true);
    }

    // ADMIN Get research request details
    static async getAdminRequestById(requestId: string) {
        return this.findRequest({ _id: this.toObjectId(requestId, "research request ID") }, true);
    }
}