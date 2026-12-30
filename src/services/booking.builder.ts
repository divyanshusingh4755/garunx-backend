import { Package } from "../models/package.model.js";
import { Service } from "../models/service.model.js";
import type {
  IBookingEntry,
  IBookingComponent,
  IBookingServiceConfiguration,
  IBookingTaxSummary,
  ComponentType,
} from "../models/booking.model.js";
import type { ICart, ISelectedComponent } from "../models/cart.model.js";
import { Types } from "mongoose";
import { Component, type IComponent } from "../models/component.model.js";
import { ServiceComponent } from "../models/servicecomponent.model.js";

interface PackageCartServiceLine {
  serviceId: Types.ObjectId;
  subServices: {
    subServiceId: Types.ObjectId;
    name: string;
    description: string;
    image?: string;
  }[];
  components: ISelectedComponent[];
  priceBeforeDiscount: number;
  discountAmount: number;
  price: number;
  commissionPercentage: number;
  commissionAmount: number;
  tax?: ISelectedComponent["tax"];
}

interface BookingBuildResult {
  entries: IBookingEntry[];
  pricing: {
    baseAmount: number;
    addonAmount: number;
    subtotal: number;
    couponId?: Types.ObjectId;
    couponCode?: string;
    discountAmount: number;
    commissionPercentage: number;
    commissionBaseAmount: number;
    commissionAmount: number;
    coordinatorPayableAmount: number;
    taxSummary: IBookingTaxSummary;
    grandTotal: number;
  };
}

type CartWithOptionalToObject = ICart & { toObject?: () => ICart };

export class BookingBuilder {
  private static toPlainCart(cart: ICart): ICart {
    const possibleDocument = cart as CartWithOptionalToObject;

    if (typeof possibleDocument.toObject === "function") {
      return possibleDocument.toObject();
    }
    return cart;
  }

  private static validateCartType(cart: ICart): "SERVICE" | "PACKAGE" {
    const hasService = Boolean(cart.serviceId);
    const hasPackage = Boolean(cart.packageId);

    if (hasService === hasPackage) {
      throw new Error(
        hasService
          ? "Cart cannot contain both serviceId and packageId"
          : "Cart must contain either serviceId or packageId",
      );
    }

    return hasService ? "SERVICE" : "PACKAGE";
  }

  private static buildTaxSummary(taxSummary: ICart["taxSummary"]): IBookingTaxSummary {
    return {
      taxableAmount: taxSummary?.taxableAmount ?? 0,
      cgstAmount: taxSummary?.cgstAmount ?? 0,
      sgstAmount: taxSummary?.sgstAmount ?? 0,
      igstAmount: taxSummary?.igstAmount ?? 0,
      totalTax: taxSummary?.totalTax ?? 0,
      ...(taxSummary?.supplierStateCode ? { supplierStateCode: taxSummary.supplierStateCode } : {}),
      ...(taxSummary?.placeOfSupplyStateCode
        ? { placeOfSupplyStateCode: taxSummary.placeOfSupplyStateCode }
        : {}),
    };
  }

  private static buildMainPricing(cart: ICart): BookingBuildResult["pricing"] {
    return {
      baseAmount: cart.basePrice,
      addonAmount: cart.addonPrice,
      subtotal: cart.subtotal,
      ...(cart.couponId && cart.couponCode
        ? { couponId: cart.couponId, couponCode: cart.couponCode }
        : {}),
      discountAmount: cart.discountAmount,
      // Copy finalized ADMIN commission snapshot from cart. Do NOT recalculate here.
      commissionPercentage: cart.commissionPercentage,
      commissionBaseAmount: cart.commissionBaseAmount,
      commissionAmount: cart.commissionAmount,
      // Final coordinator share
      coordinatorPayableAmount: cart.coordinatorPayableAmount,
      taxSummary: this.buildTaxSummary(cart.taxSummary),
      grandTotal: cart.totalAmount,
    };
  }

  static async buildFromCart(cart: ICart): Promise<BookingBuildResult> {
    const plainCart = this.toPlainCart(cart);
    const cartType = this.validateCartType(plainCart);
    return cartType === "SERVICE"
      ? this.buildServiceBooking(plainCart)
      : this.buildPackageBooking(plainCart);
  }

  static async buildServiceBooking(cart: ICart): Promise<BookingBuildResult> {
    if (!cart.serviceId) {
      throw new Error("Service ID is required for service booking");
    }
    if (cart.packageId) {
      throw new Error("Service booking cart cannot contain packageId");
    }

    const service = await Service.findById(cart.serviceId).lean();
    if (!service) {
      throw new Error("Service not found");
    }

    const plainCart = this.toPlainCart(cart);

    const selectedComponents = [
      ...(plainCart.selectedComponents ?? []).map((component) => ({
        ...component,
        componentType: "DEFAULT" as const,
      })),
      ...(plainCart.addonComponents ?? []).map((component) => ({
        ...component,
        componentType: "ADDON" as const,
      })),
    ];

    const components = await this.buildComponentSnapshots(
      selectedComponents,
      service._id,
      cart.tierId,
      "SERVICE.selectedComponents",
    );

    // For direct SERVICE cart, selectedServices[0] represents the main service itself.
    const mainCartService = plainCart.selectedServices?.find(
      (selectedService) => selectedService.serviceId.toString() === service._id.toString(),
    );

    const entry: IBookingEntry = {
      entryType: "SERVICE",
      serviceConfiguration: {
        serviceId: service._id,
        serviceSnapshot: {
          name: service.name,
          ...(service.shortDescription ? { shortDescription: service.shortDescription } : {}),
          ...(service.thumbnailImage ? { thumbnailImage: service.thumbnailImage } : {}),
          ...(service.serviceReference ? { serviceReference: service.serviceReference } : {}),
        },
        serviceRole: "PRIMARY",

        // Copy the cart snapshot. Do NOT query SubServiceComponent again.
        subServices:
          mainCartService?.subServices?.map((subService) => ({
            subServiceId: subService.subServiceId,
            name: subService.name,
            description: subService.description,
            ...(subService.image ? { image: subService.image } : {}),
          })) ?? [],
        tier: { tierId: cart.tierId, name: cart.tierName },
        location: { locationId: cart.locationId, name: cart.locationName },
        components,
        pricing: {
          priceBeforeDiscount: cart.subtotal,
          discountAmount: cart.discountAmount,
          finalAmount: cart.totalAmount,
          commissionPercentage: cart.commissionPercentage,
          commissionAmount: cart.commissionAmount,
          taxSummary: this.buildTaxSummary(cart.taxSummary),
        },
      },
    };

    return {
      entries: [entry],
      pricing: this.buildMainPricing(cart),
    };
  }

  static async buildPackageBooking(cart: ICart): Promise<BookingBuildResult> {
    const plainCart = this.toPlainCart(cart);
    if (!plainCart.packageId) {
      throw new Error("Package ID is required for package booking");
    }
    if (plainCart.serviceId) {
      throw new Error("Package booking cart cannot contain serviceId");
    }

    const packageDocument = await Package.findById(plainCart.packageId).lean();
    if (!packageDocument) {
      throw new Error("Package not found");
    }

    const selectedCartServices = plainCart.selectedServices ?? [];
    const addonCartServices = plainCart.addonServices ?? [];
    const allServiceIds = [
      ...selectedCartServices.map((service) => service.serviceId),
      ...addonCartServices.map((service) => service.serviceId),
    ];

    const services =
      allServiceIds.length > 0 ? await Service.find({ _id: { $in: allServiceIds } }).lean() : [];
    const serviceMap = new Map(services.map((service) => [service._id.toString(), service]));

    const selectedServices: IBookingServiceConfiguration[] = [];
    for (const selectedService of selectedCartServices) {
      if (!selectedService.serviceId) {
        throw new Error("Invalid selected package service: serviceId is missing");
      }

      const service = serviceMap.get(selectedService.serviceId.toString());
      if (!service) {
        throw new Error(`Service not found: ${selectedService.serviceId.toString()}`);
      }

      selectedServices.push(
        await this.buildPackageServiceConfiguration(
          plainCart,
          service,
          selectedService,
          "INCLUDED",
        ),
      );
    }

    const addonServices: IBookingServiceConfiguration[] = [];
    for (const addonService of addonCartServices) {
      if (!addonService.serviceId) {
        throw new Error("Invalid addon package service: serviceId is missing");
      }

      const service = serviceMap.get(addonService.serviceId.toString());
      if (!service) {
        throw new Error(`Addon service not found: ${addonService.serviceId.toString()}`);
      }
      addonServices.push(
        await this.buildPackageServiceConfiguration(plainCart, service, addonService, "ADDON"),
      );
    }

    const entry: IBookingEntry = {
      entryType: "PACKAGE",

      packageConfiguration: {
        packageId: packageDocument._id,
        packageSnapshot: {
          name: packageDocument.name,
          ...(packageDocument.shortDescription
            ? { shortDescription: packageDocument.shortDescription }
            : {}),
          ...(packageDocument.thumbnailImage
            ? { thumbnailImage: packageDocument.thumbnailImage }
            : {}),
          ...(packageDocument.packageReference
            ? { packageReference: packageDocument.packageReference }
            : {}),
        },
        selectedServices,
        addonServices,
        pricing: {
          baseAmount: plainCart.basePrice,
          addonAmount: plainCart.addonPrice,
          subtotal: plainCart.subtotal,
          discountAmount: plainCart.discountAmount,
          commissionPercentage: plainCart.commissionPercentage,
          commissionBaseAmount: plainCart.commissionBaseAmount,
          commissionAmount: plainCart.commissionAmount,
          coordinatorPayableAmount: plainCart.coordinatorPayableAmount,
          taxSummary: this.buildTaxSummary(plainCart.taxSummary),
          grandTotal: plainCart.totalAmount,
        },
      },
    };

    return { entries: [entry], pricing: this.buildMainPricing(plainCart) };
  }

  private static async buildPackageServiceConfiguration(
    cart: ICart,
    service: {
      _id: Types.ObjectId;
      name: string;
      shortDescription?: string;
      thumbnailImage?: string;
      serviceReference?: string;
    },
    selectedService: PackageCartServiceLine,
    serviceRole: "INCLUDED" | "ADDON",
  ): Promise<IBookingServiceConfiguration> {
    if (!selectedService?.serviceId) {
      throw new Error(`Invalid ${serviceRole.toLowerCase()} package service: serviceId is missing`);
    }

    const packageComponents = (selectedService.components ?? []).map((component, index) => {
      if (!component?.componentId) {
        throw new Error(
          `Invalid component at index ${index} for service "${service.name}": componentId is missing`,
        );
      }

      for (const [itemIndex, item] of (component.items ?? []).entries()) {
        if (!item?.itemId) {
          throw new Error(
            `Invalid item at index ${itemIndex} in component "${component.name}" for service "${service.name}": itemId is missing`,
          );
        }
      }

      return { ...component, componentType: "DEFAULT" as const };
    });

    const components = await this.buildComponentSnapshots(
      packageComponents,
      service._id,
      cart.tierId,
      `PACKAGE.${serviceRole}.${service.name}.components`,
    );

    return {
      serviceId: service._id,
      serviceSnapshot: {
        name: service.name,
        ...(service.shortDescription ? { shortDescription: service.shortDescription } : {}),
        ...(service.thumbnailImage ? { thumbnailImage: service.thumbnailImage } : {}),
        ...(service.serviceReference ? { serviceReference: service.serviceReference } : {}),
      },
      serviceRole,
      subServices:
        selectedService.subServices?.map((subService) => ({
          subServiceId: subService.subServiceId,
          name: subService.name,
          description: subService.description,
          ...(subService.image ? { image: subService.image } : {}),
        })) ?? [],

      tier: { tierId: cart.tierId, name: cart.tierName },
      location: { locationId: cart.locationId, name: cart.locationName },
      components,
      pricing: {
        priceBeforeDiscount: selectedService.priceBeforeDiscount,
        discountAmount: selectedService.discountAmount,
        finalAmount: selectedService.price,
        commissionPercentage: selectedService.commissionPercentage,
        commissionAmount: selectedService.commissionAmount,
        ...(selectedService.tax ? { tax: selectedService.tax } : {}),
        taxSummary: this.buildTaxSummaryFromLine(selectedService.tax),
      },
    };
  }

  private static buildTaxSummaryFromLine(
    tax: ISelectedComponent["tax"] | undefined,
  ): IBookingTaxSummary {
    if (!tax) {
      return { taxableAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalTax: 0 };
    }
    return {
      taxableAmount: tax.taxableAmount,
      cgstAmount: tax.cgstAmount,
      sgstAmount: tax.sgstAmount,
      igstAmount: tax.igstAmount,
      totalTax: tax.totalTax,
    };
  }

  private static async buildComponentSnapshots(
    components: Array<ISelectedComponent & { componentType: ComponentType }>,
    serviceId: Types.ObjectId,
    tierId: Types.ObjectId,
    source: string,
  ): Promise<IBookingComponent[]> {
    if (components.length === 0) {
      return [];
    }

    for (const [index, component] of components.entries()) {
      if (!component?.componentId) {
        throw new Error(`Invalid booking component at ${source}[${index}]: componentId is missing`);
      }

      if (!Types.ObjectId.isValid(component.componentId.toString())) {
        throw new Error(
          `Invalid componentId at ${source}[${index}]: ${String(component.componentId)}`,
        );
      }

      for (const [itemIndex, item] of (component.items ?? []).entries()) {
        if (!item?.itemId) {
          throw new Error(
            `Invalid booking item at ${source}[${index}].items[${itemIndex}]: itemId is missing`,
          );
        }

        if (!Types.ObjectId.isValid(item.itemId.toString())) {
          throw new Error(`Invalid itemId at ${source}[${index}].items[${itemIndex}]`);
        }
      }
    }

    const componentIds = components.map((component) => component.componentId);
    const [componentDocs, serviceComponents] = await Promise.all([
      Component.find({ _id: { $in: componentIds } }).lean(),
      ServiceComponent.find({ serviceId, tierId, componentId: { $in: componentIds } }).lean(),
    ]);

    const componentMap = new Map(
      componentDocs.map((component: IComponent) => [component._id.toString(), component]),
    );
    const serviceComponentMap = new Map(
      serviceComponents.map((serviceComponent) => [
        serviceComponent.componentId.toString(),
        serviceComponent,
      ]),
    );

    return components.map((component): IBookingComponent => {
      const componentId = component.componentId.toString();
      const componentDocument = componentMap.get(componentId);
      const serviceComponent = serviceComponentMap.get(componentId);
      const bookingComponent: IBookingComponent = {
        componentType: component.componentType,
        componentId: component.componentId,
        name: componentDocument?.name ?? component.name,
        isRequired: serviceComponent?.isRequired ?? false,
        isRemovable: componentDocument?.isRemovable ?? false,
        isBundled: componentDocument?.isBundled ?? false,
        selected: true,
        selectedItems: (component.items ?? []).map((item) => ({
          itemId: item.itemId,
          name: item.name,
        })),
        pricing: {
          priceBeforeDiscount: component.priceBeforeDiscount,
          discountAmount: component.discountAmount,
          finalAmount: component.totalPrice,
          ...(component.tax ? { tax: component.tax } : {}),
        },
      };

      if (serviceComponent?._id) {
        bookingComponent.serviceComponentId = serviceComponent._id;
      }

      if (componentDocument?.description) {
        bookingComponent.description = componentDocument.description;
      }

      if (componentDocument?.imageUrl) {
        bookingComponent.imageUrl = componentDocument.imageUrl;
      }

      return bookingComponent;
    });
  }
}
