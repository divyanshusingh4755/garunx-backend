import { Schema } from "mongoose";
export declare const HomepageFeatured: import("mongoose").Model<{
    _id: string;
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
} & import("mongoose").DefaultTimestampProps, {}, {}, {
    id: string;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
} & import("mongoose").DefaultTimestampProps, {
    id: string;
}, {
    timestamps: true;
}> & Omit<{
    _id: string;
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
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
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, {
    _id: string;
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
} & import("mongoose").DefaultTimestampProps, {
    id: string;
}, Omit<import("mongoose").DefaultSchemaOptions, "timestamps"> & {
    timestamps: true;
}> & Omit<{
    _id: string;
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
} & import("mongoose").DefaultTimestampProps & Required<{
    _id: string;
}> & {
    __v: number;
}, "id"> & {
    id: string;
}, unknown, {
    _id: string;
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
    createdAt: NativeDate;
    updatedAt: NativeDate;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>, {
    _id: string;
    updatedBy: string;
    serviceIds: import("mongoose").Types.ObjectId[];
    packageIds: import("mongoose").Types.ObjectId[];
    createdAt: NativeDate;
    updatedAt: NativeDate;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>;
//# sourceMappingURL=homepage-featured.model.d.ts.map