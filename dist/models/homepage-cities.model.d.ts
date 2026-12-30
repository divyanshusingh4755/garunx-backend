import { Schema } from "mongoose";
export declare const HomepageCities: import("mongoose").Model<{
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }>;
    updatedBy: string;
} & import("mongoose").DefaultTimestampProps, {}, {}, {
    id: string;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }>;
    updatedBy: string;
} & import("mongoose").DefaultTimestampProps, {
    id: string;
}, {
    timestamps: true;
}> & Omit<{
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }>;
    updatedBy: string;
} & import("mongoose").DefaultTimestampProps & Required<{
    _id: string;
}> & {
    __v: number;
}, "id"> & {
    id: string;
}, Schema<any, import("mongoose").Model<any, any, any, any, any, any, any>, {}, {}, {}, {}, {
    timestamps: true;
}, {
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }>;
    updatedBy: string;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, {
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }>;
    updatedBy: string;
} & import("mongoose").DefaultTimestampProps, {
    id: string;
}, Omit<import("mongoose").DefaultSchemaOptions, "timestamps"> & {
    timestamps: true;
}> & Omit<{
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: unknown;
    }>;
    updatedBy: string;
} & import("mongoose").DefaultTimestampProps & Required<{
    _id: string;
}> & {
    __v: number;
}, "id"> & {
    id: string;
}, unknown, {
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: {};
    }, import("mongoose").Types.Subdocument<{}, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: {};
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: {};
    }>;
    updatedBy: string;
    createdAt: NativeDate;
    updatedAt: NativeDate;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>, {
    _id: string;
    items: import("mongoose").Types.DocumentArray<{
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: {};
    }, import("mongoose").Types.Subdocument<{}, unknown, {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: {};
    }, {}, {}> & {
        tags: string[];
        cityId: import("mongoose").Types.ObjectId;
        actionLabel: string;
        actionHref: string;
        _id?: {};
    }>;
    updatedBy: string;
    createdAt: NativeDate;
    updatedAt: NativeDate;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>;
//# sourceMappingURL=homepage-cities.model.d.ts.map