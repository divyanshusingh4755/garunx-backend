import { User } from "../models/user.model.js";
export async function sortByRelatedUser({ model, filter, userField, sortOrder, skip, limit, }) {
    const direction = sortOrder === "asc" ? 1 : -1;
    const pipeline = [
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
        .aggregate(pipeline)
        .collation({
        locale: "en",
        strength: 2,
        numericOrdering: true,
    })
        .exec();
    return rows.map((row) => row._id);
}
//# sourceMappingURL=sortByRelatedUser.js.map