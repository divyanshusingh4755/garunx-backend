import type { Model, PipelineStage } from "mongoose";
import { User } from "../models/user.model.js";

interface RelatedUserSortOptions<T> {
    model: Model<T>;
    filter: Record<string, unknown>;
    userField: "requesterId" | "reviewerId";
    sortOrder: "asc" | "desc";
    skip: number;
    limit: number;
}

export async function sortByRelatedUser<T>({
    model,
    filter,
    userField,
    sortOrder,
    skip,
    limit,
}: RelatedUserSortOptions<T>) {
    const direction: 1 | -1 =
        sortOrder === "asc" ? 1 : -1;

    const pipeline: PipelineStage[] = [
        {
            $match: filter,
        },
        {
            $lookup: {
                from: User.collection.name,
                localField: userField,
                foreignField: "_id",
                as: "_sortUser",
            },
        },
        {
            $addFields: {
                _sortName: {
                    $ifNull: [
                        {
                            $arrayElemAt: [
                                "$_sortUser.fullName",
                                0,
                            ],
                        },
                        "",
                    ],
                },
            },
        },
        {
            $sort: {
                _sortName: direction,
                _id: direction,
            },
        },
        {
            $skip: skip,
        },
        {
            $limit: limit,
        },
        {
            $project: {
                _id: 1,
            },
        },
    ];

    const rows = await model
        .aggregate<{ _id: unknown }>(pipeline)
        .collation({
            locale: "en",
            strength: 2,
            numericOrdering: true,
        })
        .exec();

    return rows.map((row) => row._id);
}